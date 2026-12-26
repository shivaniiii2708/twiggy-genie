import hashlib
import secrets
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

try:
    from backend.database import User, get_db
except ImportError:
    from database import User, get_db

router = APIRouter(prefix="/api", tags=["auth"])

CITY_COORDS = {
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}


def normalize_diet(diet: Optional[str]) -> str:
    d = (diet or "veg").strip().lower()
    if d in ("egg", "eggetarian"):
        return "eggetarian"
    if d in ("non-veg", "nonveg", "non_veg"):
        return "nonveg"
    if d == "jain":
        return "jain"
    return "veg"


def get_city_coordinates(city: Optional[str]) -> tuple[str, float, float]:
    clean_city = (city or "Bengaluru").strip()
    coords = CITY_COORDS.get(clean_city.lower(), (12.9716, 77.5946))
    return clean_city, coords[0], coords[1]


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


class SignupRequest(BaseModel):
    name: str = "Shivani"
    email: str
    password: str
    city: str = "Bengaluru"
    address: str = "MG Road"
    diet: str = "veg"
    allergens: List[str] = Field(default_factory=list)
    budget: float = 500.0


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdateRequest(BaseModel):
    city: Optional[str] = None
    address: Optional[str] = None
    diet: Optional[str] = None
    allergens: Optional[List[str]] = None
    budget: Optional[float] = None


class EvalTokenRequest(BaseModel):
    diet: str = "veg"
    allergens: List[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    budget: float = 500.0


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    user = db.query(User).filter(User.token == token).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid token")
    return user


@router.post("/auth/signup")
def signup(req: SignupRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == req.email.lower().strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    clean_city, lat, lng = get_city_coordinates(req.city)
    token = f"twg_{secrets.token_urlsafe(24)}"
    user = User(
        id=f"U_{uuid.uuid4().hex[:8]}",
        email=req.email.lower().strip(),
        password_hash=hash_password(req.password),
        name=req.name.strip(),
        city=clean_city,
        address=f"{req.address.strip()}, {clean_city}",
        lat=lat,
        lng=lng,
        diet=normalize_diet(req.diet),
        allergens=[a.strip().lower() for a in req.allergens if a.strip()],
        budget=float(req.budget),
        token=token,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {
        "token": user.token,
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "city": user.city,
            "address": user.address,
            "diet": user.diet,
            "allergens": user.allergens,
            "budget": user.budget,
        },
    }


@router.post("/auth/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower().strip()).first()
    if not user or user.password_hash != hash_password(req.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {
        "token": user.token,
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "city": user.city,
            "address": user.address,
            "diet": user.diet,
            "allergens": user.allergens,
            "budget": user.budget,
        },
    }


@router.get("/auth/me")
def get_me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "city": user.city,
        "address": user.address,
        "diet": user.diet,
        "allergens": user.allergens,
        "budget": user.budget,
    }


@router.patch("/auth/profile")
def update_profile(
    req: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if req.city is not None:
        clean_city, lat, lng = get_city_coordinates(req.city)
        user.city = clean_city
        user.lat = lat
        user.lng = lng
    if req.address is not None:
        user.address = req.address.strip()
    if req.diet is not None:
        user.diet = normalize_diet(req.diet)
    if req.allergens is not None:
        user.allergens = [a.strip().lower() for a in req.allergens if a.strip()]
    if req.budget is not None:
        user.budget = float(req.budget)

    db.commit()
    db.refresh(user)
    return {
        "id": user.id,
        "city": user.city,
        "address": user.address,
        "diet": user.diet,
        "allergens": user.allergens,
        "budget": user.budget,
    }


@router.post("/eval/token")
def create_eval_token(req: EvalTokenRequest, db: Session = Depends(get_db)):
    clean_city, lat, lng = get_city_coordinates(req.city)
    token = f"twg_{secrets.token_urlsafe(24)}"
    user = User(
        id=f"EVAL_{uuid.uuid4().hex[:8]}",
        name=f"Eval User ({clean_city})",
        city=clean_city,
        address=f"Central Hub, {clean_city}",
        lat=lat,
        lng=lng,
        diet=normalize_diet(req.diet),
        allergens=[a.strip().lower() for a in req.allergens if a.strip()],
        budget=float(req.budget),
        token=token,
    )
    db.add(user)
    db.commit()
    return {"token": token}