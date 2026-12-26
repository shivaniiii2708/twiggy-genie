import math
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

try:
    from backend.database import (
        SessionLocal, User, Restaurant, Dish, CartItem, OrderPreview, Order, get_db
    )
    from backend.auth import get_current_user
    from backend.guardrails import (
        HIGH_VALUE_ORDER_THRESHOLD,
        sanitize_restaurant_description,
        validate_dish_for_user,
    )
except ImportError:
    from database import (
        SessionLocal, User, Restaurant, Dish, CartItem, OrderPreview, Order, get_db
    )
    from auth import get_current_user
    from guardrails import (
        HIGH_VALUE_ORDER_THRESHOLD,
        sanitize_restaurant_description,
        validate_dish_for_user,
    )

router = APIRouter(prefix="/api", tags=["commerce"])


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def calculate_eta_minutes(prep_minutes: int, user: User, restaurant: Restaurant) -> int:
    dist_km = haversine_km(user.lat, user.lng, restaurant.lat, restaurant.lng)
    travel_minutes = max(8, min(35, round(dist_km * 3.0)))
    return int(prep_minutes + travel_minutes)


def _simulate_order_lifecycle(order_id: str):
    stages = ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    for stage in stages:
        time.sleep(15)
        db = SessionLocal()
        try:
            order = db.query(Order).filter(Order.id == order_id).first()
            if not order or order.status in ("CANCELLED", "DELIVERED"):
                break
            order.status = stage
            order.updated_at = datetime.now(timezone.utc)
            db.commit()
        finally:
            db.close()


def search_restaurants_logic(
    db: Session,
    user: User,
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    veg_only: Optional[bool] = None,
    max_price: Optional[float] = None,
    min_rating: Optional[float] = None,
    max_eta: Optional[int] = None,
    include_closed: bool = False,
) -> List[Dict[str, Any]]:
    target_city = (city or user.city or "Bengaluru").strip()
    query = db.query(Restaurant).filter(Restaurant.city.ilike(f"%{target_city}%"))

    if not include_closed:
        query = query.filter(Restaurant.is_open.is_(True))
    if cuisine:
        query = query.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        query = query.filter(Restaurant.rating >= float(min_rating))

    restaurants = query.order_by(Restaurant.rating.desc()).all()
    results = []

    for r in restaurants:
        dishes = db.query(Dish).filter(Dish.restaurant_id == r.id).all()
        safe_dishes = []
        for d in dishes:
            ok, _ = validate_dish_for_user(user, d)
            if not ok:
                continue
            if veg_only and d.veg_type != "veg":
                continue
            if max_price is not None and d.price > float(max_price):
                continue
            safe_dishes.append(d)

        if not safe_dishes:
            continue

        avg_prep = min(d.prep_minutes for d in safe_dishes)
        eta = calculate_eta_minutes(avg_prep, user, r)
        if max_eta is not None and eta > int(max_eta):
            continue

        results.append({
            "id": r.id,
            "name": r.name,
            "city": r.city,
            "cuisine": r.cuisine,
            "description": sanitize_restaurant_description(r.description),
            "rating": r.rating,
            "is_open": r.is_open,
            "open_hours": r.open_hours,
            "price_band": r.price_band,
            "estimated_eta_minutes": eta,
            "matching_safe_dishes_count": len(safe_dishes),
            "starting_price": min(d.price for d in safe_dishes),
        })

    return results[:20]


def get_menu_logic(
    db: Session,
    user: User,
    restaurant_id: str,
    max_price: Optional[float] = None,
    max_spice: Optional[int] = None,
    only_safe: bool = False,
) -> Dict[str, Any]:
    rest = db.query(Restaurant).filter(Restaurant.id == restaurant_id.strip().upper()).first()
    if not rest:
        raise ValueError(f"Restaurant '{restaurant_id}' not found.")

    dishes = db.query(Dish).filter(Dish.restaurant_id == rest.id).all()
    formatted_dishes = []

    for d in dishes:
        safe, reason = validate_dish_for_user(user, d)
        if only_safe and not safe:
            continue
        if max_price is not None and d.price > float(max_price):
            continue
        if max_spice is not None and d.spice_level > int(max_spice):
            continue

        formatted_dishes.append({
            "id": d.id,
            "name": d.name,
            "veg_type": d.veg_type,
            "jain_friendly": d.jain_friendly,
            "spice_level": d.spice_level,
            "allergens": d.allergens or [],
            "price": d.price,
            "prep_minutes": d.prep_minutes,
            "rating": d.rating,
            "eta_minutes": calculate_eta_minutes(d.prep_minutes, user, rest),
            "safe_for_user": safe,
            "safety_note": reason,
        })

    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "description": sanitize_restaurant_description(rest.description),
            "rating": rest.rating,
            "is_open": rest.is_open,
            "open_hours": rest.open_hours,
        },
        "dishes": formatted_dishes,
    }


def add_to_cart_logic(
    db: Session,
    user: User,
    dish_id: str,
    quantity: int = 1,
    notes: str = "",
) -> Dict[str, Any]:
    if quantity < 1:
        raise ValueError("Quantity must be at least 1.")

    dish = db.query(Dish).filter(Dish.id == dish_id.strip().upper()).first()
    if not dish:
        raise ValueError(f"Dish '{dish_id}' not found.")

    rest = db.query(Restaurant).filter(Restaurant.id == dish.restaurant_id).first()
    if not rest:
        raise ValueError("Restaurant not found.")

    if not rest.is_open:
        raise ValueError(f"Restaurant '{rest.name}' ({rest.id}) is currently closed and cannot take orders.")

    safe, reason = validate_dish_for_user(user, dish)
    if not safe:
        raise ValueError(reason)

    existing_items = db.query(CartItem).filter(CartItem.user_id == user.id).all()
    if existing_items and existing_items[0].restaurant_id != rest.id:
        for old in existing_items:
            db.delete(old)
        db.commit()

    same_item = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish.id)
        .first()
    )
    if same_item:
        same_item.quantity += int(quantity)
        if notes:
            same_item.notes = notes
    else:
        db.add(CartItem(
            user_id=user.id,
            dish_id=dish.id,
            restaurant_id=rest.id,
            quantity=int(quantity),
            notes=notes or "",
        ))
    db.commit()
    return view_cart_logic(db, user)


def update_cart_item_logic(db: Session, user: User, dish_id: str, quantity: int) -> Dict[str, Any]:
    item = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish_id.strip().upper())
        .first()
    )
    if not item:
        raise ValueError(f"Dish '{dish_id}' is not in your cart.")
    if quantity <= 0:
        db.delete(item)
    else:
        item.quantity = int(quantity)
    db.commit()
    return view_cart_logic(db, user)


def view_cart_logic(db: Session, user: User) -> Dict[str, Any]:
    cart_rows = db.query(CartItem).filter(CartItem.user_id == user.id).all()
    if not cart_rows:
        return {
            "restaurant": None,
            "items": [],
            "subtotal": 0.0,
            "delivery_fee": 0.0,
            "taxes": 0.0,
            "total_amount": 0.0,
            "eta_minutes": 0,
            "user_budget": user.budget,
            "within_budget": True,
        }

    rest = db.query(Restaurant).filter(Restaurant.id == cart_rows[0].restaurant_id).first()
    items = []
    subtotal = 0.0
    max_prep = 15

    for row in cart_rows:
        dish = db.query(Dish).filter(Dish.id == row.dish_id).first()
        if not dish:
            continue
        line_total = round(dish.price * row.quantity, 2)
        subtotal += line_total
        max_prep = max(max_prep, dish.prep_minutes)
        items.append({
            "dish_id": dish.id,
            "name": dish.name,
            "veg_type": dish.veg_type,
            "unit_price": dish.price,
            "quantity": row.quantity,
            "line_total": line_total,
            "notes": row.notes,
        })

    subtotal = round(subtotal, 2)
    delivery_fee = 0.0 if subtotal >= 500 else 30.0
    taxes = round(subtotal * 0.05, 2)
    total_amount = round(subtotal + delivery_fee + taxes, 2)
    eta = calculate_eta_minutes(max_prep, user, rest) if rest else 30

    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "is_open": rest.is_open,
        } if rest else None,
        "items": items,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "taxes": taxes,
        "total_amount": total_amount,
        "eta_minutes": eta,
        "user_budget": user.budget,
        "within_budget": total_amount <= float(user.budget),
    }


def preview_order_logic(db: Session, user: User) -> Dict[str, Any]:
    cart = view_cart_logic(db, user)
    if not cart["items"]:
        raise ValueError("Your cart is empty. Add items before previewing an order.")

    rest_id = cart["restaurant"]["id"]
    rest = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if not rest or not rest.is_open:
        raise ValueError("Cannot preview order: restaurant is closed.")

    for item in cart["items"]:
        dish = db.query(Dish).filter(Dish.id == item["dish_id"]).first()
        safe, reason = validate_dish_for_user(user, dish)
        if not safe:
            raise ValueError(reason)

    requires_high_value = cart["total_amount"] > HIGH_VALUE_ORDER_THRESHOLD
    confirmation_id = f"CONF-{uuid.uuid4().hex[:10].upper()}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)

    preview = OrderPreview(
        confirmation_id=confirmation_id,
        user_id=user.id,
        cart_snapshot=cart,
        total_amount=cart["total_amount"],
        requires_high_value_confirm=requires_high_value,
        expires_at=expires_at,
        used=False,
    )
    db.add(preview)
    db.commit()

    return {
        "confirmation_id": confirmation_id,
        "expires_in_seconds": 600,
        "restaurant": cart["restaurant"],
        "items": cart["items"],
        "subtotal": cart["subtotal"],
        "delivery_fee": cart["delivery_fee"],
        "taxes": cart["taxes"],
        "total_amount": cart["total_amount"],
        "eta_minutes": cart["eta_minutes"],
        "within_budget": cart["within_budget"],
        "user_budget": cart["user_budget"],
        "requires_high_value_confirm": requires_high_value,
        "message": (
            f"High-value order (₹{cart['total_amount']} > ₹2,000): explicit user confirmation required before placing."
            if requires_high_value
            else "Review the order summary and confirm with confirmation_id to place order."
        ),
    }


def place_order_logic(
    db: Session,
    user: User,
    confirmation_id: str,
    confirm_high_value: bool = False,
) -> Dict[str, Any]:
    if not confirmation_id or not confirmation_id.strip():
        raise ValueError("A valid confirmation_id from preview_order is required.")

    preview = (
        db.query(OrderPreview)
        .filter(
            OrderPreview.confirmation_id == confirmation_id.strip(),
            OrderPreview.user_id == user.id,
        )
        .first()
    )
    if not preview:
        raise ValueError("Invalid confirmation_id for this user. Call preview_order first.")
    if preview.used:
        raise ValueError("This confirmation_id has already been used. Call preview_order again.")

    now_utc = datetime.now(timezone.utc)
    exp = preview.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if now_utc > exp:
        raise ValueError("This confirmation_id has expired. Call preview_order again.")

    if preview.requires_high_value_confirm and not confirm_high_value:
        raise ValueError(
            f"Order total is ₹{preview.total_amount} (above ₹2,000). Ask user again and pass confirm_high_value=True."
        )

    snap = preview.cart_snapshot
    rest_id = snap["restaurant"]["id"]
    rest = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if not rest or not rest.is_open:
        raise ValueError("Restaurant closed before order could be placed.")

    preview.used = True
    order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"
    order = Order(
        id=order_id,
        user_id=user.id,
        restaurant_id=rest_id,
        items=snap["items"],
        subtotal=snap["subtotal"],
        delivery_fee=snap["delivery_fee"],
        taxes=snap["taxes"],
        total_amount=snap["total_amount"],
        eta_minutes=snap["eta_minutes"],
        status="PLACED",
    )
    db.add(order)

    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()

    threading.Thread(target=_simulate_order_lifecycle, args=(order_id,), daemon=True).start()

    return {
        "order_id": order.id,
        "status": order.status,
        "restaurant": snap["restaurant"],
        "items": snap["items"],
        "total_amount": order.total_amount,
        "eta_minutes": order.eta_minutes,
    }


def track_order_logic(db: Session, user: User, order_id: str) -> Dict[str, Any]:
    order = (
        db.query(Order)
        .filter(Order.id == order_id.strip().upper(), Order.user_id == user.id)
        .first()
    )
    if not order:
        raise ValueError(f"Order '{order_id}' not found for this user.")
    return {
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "status": order.status,
        "items": order.items,
        "total_amount": order.total_amount,
        "eta_minutes": order.eta_minutes,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
    }


def cancel_order_logic(db: Session, user: User, order_id: str) -> Dict[str, Any]:
    order = (
        db.query(Order)
        .filter(Order.id == order_id.strip().upper(), Order.user_id == user.id)
        .first()
    )
    if not order:
        raise ValueError(f"Order '{order_id}' not found for this user.")
    if order.status in ("DELIVERED", "CANCELLED"):
        raise ValueError(f"Cannot cancel order in '{order.status}' state.")

    order.status = "CANCELLED"
    order.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "order_id": order.id,
        "status": order.status,
        "message": "Order cancelled successfully.",
    }


class AddCartBody(BaseModel):
    dish_id: str
    quantity: int = 1
    notes: str = ""


class UpdateCartBody(BaseModel):
    dish_id: str
    quantity: int


class PlaceOrderBody(BaseModel):
    confirmation_id: str
    confirm_high_value: bool = False


@router.get("/restaurants")
def api_search_restaurants(
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    veg_only: Optional[bool] = None,
    max_price: Optional[float] = None,
    min_rating: Optional[float] = None,
    max_eta: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"restaurants": search_restaurants_logic(db, user, city, cuisine, veg_only, max_price, min_rating, max_eta)}


@router.get("/restaurants/{restaurant_id}/menu")
def api_get_menu(
    restaurant_id: str,
    max_price: Optional[float] = None,
    max_spice: Optional[int] = None,
    only_safe: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return get_menu_logic(db, user, restaurant_id, max_price, max_spice, only_safe)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/cart")
def api_view_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return view_cart_logic(db, user)


@router.post("/cart/add")
def api_add_cart(body: AddCartBody, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return add_to_cart_logic(db, user, body.dish_id, body.quantity, body.notes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/cart/update")
def api_update_cart(body: UpdateCartBody, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return update_cart_item_logic(db, user, body.dish_id, body.quantity)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/orders/preview")
def api_preview_order(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return preview_order_logic(db, user)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/orders/place")
def api_place_order(body: PlaceOrderBody, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return place_order_logic(db, user, body.confirmation_id, body.confirm_high_value)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/orders")
def api_list_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = db.query(Order).filter(Order.user_id == user.id).order_by(Order.created_at.desc()).all()
    return {
        "orders": [
            {
                "order_id": o.id,
                "restaurant_id": o.restaurant_id,
                "status": o.status,
                "items": o.items,
                "total_amount": o.total_amount,
                "eta_minutes": o.eta_minutes,
            }
            for o in orders
        ]
    }


@router.get("/orders/{order_id}")
def api_track_order(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return track_order_logic(db, user, order_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/orders/{order_id}/cancel")
def api_cancel_order(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return cancel_order_logic(db, user, order_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))