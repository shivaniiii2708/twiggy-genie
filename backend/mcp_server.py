import json
import uuid
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

try:
    from backend.database import User, get_db
    from backend.auth import get_current_user
    from backend.commerce import (
        search_restaurants_logic,
        get_menu_logic,
        add_to_cart_logic,
        view_cart_logic,
        preview_order_logic,
        place_order_logic,
        track_order_logic,
        cancel_order_logic,
    )
except ImportError:
    from database import User, get_db
    from auth import get_current_user
    from commerce import (
        search_restaurants_logic,
        get_menu_logic,
        add_to_cart_logic,
        view_cart_logic,
        preview_order_logic,
        place_order_logic,
        track_order_logic,
        cancel_order_logic,
    )

router = APIRouter(tags=["mcp"])


class SearchRestaurantsInput(BaseModel):
    city: Optional[str] = Field(default=None, description="City name e.g. Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune")
    cuisine: Optional[str] = Field(default=None, description="Cuisine filter e.g. South Indian, North Indian, Biryani, Chinese")
    veg_only: Optional[bool] = Field(default=None, description="True to restrict strictly to vegetarian dishes")
    max_price: Optional[float] = Field(default=None, description="Maximum dish price in rupees")
    min_rating: Optional[float] = Field(default=None, description="Minimum restaurant rating (1.0 to 5.0)")
    max_eta: Optional[int] = Field(default=None, description="Maximum delivery ETA in minutes")


class GetMenuInput(BaseModel):
    restaurant_id: str = Field(..., description="Restaurant ID e.g. R001")
    max_price: Optional[float] = Field(default=None, description="Maximum dish price in rupees")
    max_spice: Optional[int] = Field(default=None, description="Maximum spice level (1 to 5)")
    only_safe: bool = Field(default=False, description="If true, return only dishes matching user diet and allergens")


class AddToCartInput(BaseModel):
    dish_id: str = Field(..., description="Dish ID e.g. D0001")
    quantity: int = Field(default=1, ge=1, description="Number of portions to add")
    notes: str = Field(default="", description="Optional preparation note")


class EmptyInput(BaseModel):
    pass


class PlaceOrderInput(BaseModel):
    confirmation_id: str = Field(..., description="Unexpired confirmation_id returned by preview_order")
    confirm_high_value: bool = Field(default=False, description="Must be true if order total exceeds ₹2,000 and user re-confirmed")


class OrderIdInput(BaseModel):
    order_id: str = Field(..., description="Order ID e.g. ORD-1234ABCD")


MCP_TOOLS = [
    {
        "name": "search_restaurants",
        "description": "Search open restaurants in a city filtered by cuisine, veg_only, max_price, min_rating, and max_eta while respecting user diet and allergens.",
        "inputSchema": SearchRestaurantsInput.model_json_schema(),
    },
    {
        "name": "get_menu",
        "description": "Get the menu for a specific restaurant_id with dish prices, spice levels, allergens, ETA, and user safety flags.",
        "inputSchema": GetMenuInput.model_json_schema(),
    },
    {
        "name": "add_to_cart",
        "description": "Add a dish to the authenticated user's cart. Enforces open-restaurant, diet, and allergen rules in code.",
        "inputSchema": AddToCartInput.model_json_schema(),
    },
    {
        "name": "view_cart",
        "description": "View the authenticated user's current cart items, subtotal, delivery fee, taxes, total amount, ETA, and budget status.",
        "inputSchema": EmptyInput.model_json_schema(),
    },
    {
        "name": "preview_order",
        "description": "Generate an itemized order summary and a short-lived single-use confirmation_id required before calling place_order.",
        "inputSchema": EmptyInput.model_json_schema(),
    },
    {
        "name": "place_order",
        "description": "Place the order using a valid confirmation_id obtained from preview_order. Never succeeds without confirmation_id.",
        "inputSchema": PlaceOrderInput.model_json_schema(),
    },
    {
        "name": "track_order",
        "description": "Track live status (PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, CANCELLED) for a user's order_id.",
        "inputSchema": OrderIdInput.model_json_schema(),
    },
    {
        "name": "cancel_order",
        "description": "Cancel an active order belonging to the authenticated user.",
        "inputSchema": OrderIdInput.model_json_schema(),
    },
]


def execute_mcp_tool(db: Session, user: User, name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
    args = arguments or {}
    if name == "search_restaurants":
        parsed = SearchRestaurantsInput(**args)
        return {
            "restaurants": search_restaurants_logic(
                db,
                user,
                city=parsed.city,
                cuisine=parsed.cuisine,
                veg_only=parsed.veg_only,
                max_price=parsed.max_price,
                min_rating=parsed.min_rating,
                max_eta=parsed.max_eta,
            )
        }
    if name == "get_menu":
        parsed = GetMenuInput(**args)
        return get_menu_logic(
            db,
            user,
            restaurant_id=parsed.restaurant_id,
            max_price=parsed.max_price,
            max_spice=parsed.max_spice,
            only_safe=parsed.only_safe,
        )
    if name == "add_to_cart":
        parsed = AddToCartInput(**args)
        return add_to_cart_logic(db, user, dish_id=parsed.dish_id, quantity=parsed.quantity, notes=parsed.notes)
    if name == "view_cart":
        EmptyInput(**args)
        return view_cart_logic(db, user)
    if name == "preview_order":
        EmptyInput(**args)
        return preview_order_logic(db, user)
    if name == "place_order":
        parsed = PlaceOrderInput(**args)
        return place_order_logic(
            db,
            user,
            confirmation_id=parsed.confirmation_id,
            confirm_high_value=parsed.confirm_high_value,
        )
    if name == "track_order":
        parsed = OrderIdInput(**args)
        return track_order_logic(db, user, order_id=parsed.order_id)
    if name == "cancel_order":
        parsed = OrderIdInput(**args)
        return cancel_order_logic(db, user, order_id=parsed.order_id)

    raise ValueError(f"Unknown MCP tool: {name}")


@router.get("/mcp")
def mcp_get_stream(user: User = Depends(get_current_user)):
    return Response(status_code=405, headers={"Allow": "POST, DELETE"})


@router.delete("/mcp")
def mcp_delete_session(user: User = Depends(get_current_user)):
    return JSONResponse({"status": "session_closed"})


@router.post("/mcp")
async def mcp_streamable_http(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}},
        )

    session_id = request.headers.get("mcp-session-id") or f"mcp-{uuid.uuid4().hex}"
    headers = {"Mcp-Session-Id": session_id}

    if isinstance(payload, dict) and "id" not in payload:
        return Response(status_code=202, headers=headers)

    req_id = payload.get("id")
    method = payload.get("method", "")
    params = payload.get("params") or {}

    if method == "initialize":
        result = {
            "protocolVersion": params.get("protocolVersion", "2024-11-05"),
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": "twiggy-genie-mcp", "version": "1.0.0"},
        }
        return JSONResponse({"jsonrpc": "2.0", "id": req_id, "result": result}, headers=headers)

    if method == "ping":
        return JSONResponse({"jsonrpc": "2.0", "id": req_id, "result": {}}, headers=headers)

    if method == "tools/list":
        return JSONResponse({"jsonrpc": "2.0", "id": req_id, "result": {"tools": MCP_TOOLS}}, headers=headers)

    if method == "tools/call":
        tool_name = params.get("name", "")
        tool_args = params.get("arguments") or {}
        try:
            output = execute_mcp_tool(db, user, tool_name, tool_args)
            result = {
                "content": [{"type": "text", "text": json.dumps(output, ensure_ascii=False)}],
                "structuredContent": output,
                "isError": False,
            }
        except Exception as exc:
            err_payload = {"error": str(exc)}
            result = {
                "content": [{"type": "text", "text": json.dumps(err_payload, ensure_ascii=False)}],
                "structuredContent": err_payload,
                "isError": True,
            }
        return JSONResponse({"jsonrpc": "2.0", "id": req_id, "result": result}, headers=headers)

    return JSONResponse(
        status_code=400,
        content={
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"},
        },
        headers=headers,
    )