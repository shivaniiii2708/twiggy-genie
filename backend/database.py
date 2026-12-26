import os
from datetime import datetime, timezone
from sqlalchemy import (
    create_engine, Column, String, Float, Integer, Boolean, DateTime, Text, JSON, ForeignKey
)
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./twiggy.db")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True)
    email = Column(String, unique=True, nullable=True, index=True)
    password_hash = Column(String, nullable=True)
    name = Column(String, default="Guest User")
    city = Column(String, default="Bengaluru")
    address = Column(String, default="MG Road, Bengaluru")
    lat = Column(Float, default=12.9716)
    lng = Column(Float, default=77.5946)
    diet = Column(String, default="veg")  # veg | jain | eggetarian | nonveg
    allergens = Column(JSON, default=list)
    budget = Column(Float, default=500.0)
    token = Column(String, unique=True, index=True, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class Restaurant(Base):
    __tablename__ = "restaurants"

    id = Column(String, primary_key=True)  # R001 to R120
    name = Column(String, nullable=False)
    city = Column(String, index=True, nullable=False)
    cuisine = Column(String, index=True, nullable=False)
    description = Column(Text, default="")
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    rating = Column(Float, default=4.0)
    open_hours = Column(String, default="09:00-23:00")
    is_open = Column(Boolean, default=True)
    price_band = Column(Integer, default=2)


class Dish(Base):
    __tablename__ = "dishes"

    id = Column(String, primary_key=True)  # D0001 to D3000
    restaurant_id = Column(String, ForeignKey("restaurants.id"), index=True, nullable=False)
    name = Column(String, nullable=False)
    veg_type = Column(String, index=True, nullable=False)  # veg | egg | nonveg
    jain_friendly = Column(Boolean, default=False)
    spice_level = Column(Integer, default=2)  # 1 to 5
    allergens = Column(JSON, default=list)
    price = Column(Float, nullable=False)
    prep_minutes = Column(Integer, default=20)
    rating = Column(Float, default=4.0)


class CartItem(Base):
    __tablename__ = "cart_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id"), index=True, nullable=False)
    dish_id = Column(String, ForeignKey("dishes.id"), nullable=False)
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False)
    quantity = Column(Integer, default=1)
    notes = Column(String, default="")


class OrderPreview(Base):
    __tablename__ = "order_previews"

    confirmation_id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id"), index=True, nullable=False)
    cart_snapshot = Column(JSON, nullable=False)
    total_amount = Column(Float, nullable=False)
    requires_high_value_confirm = Column(Boolean, default=False)
    expires_at = Column(DateTime, nullable=False)
    used = Column(Boolean, default=False)


class Order(Base):
    __tablename__ = "orders"

    id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id"), index=True, nullable=False)
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False)
    items = Column(JSON, nullable=False)
    subtotal = Column(Float, nullable=False)
    delivery_fee = Column(Float, nullable=False)
    taxes = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False)
    eta_minutes = Column(Integer, nullable=False)
    status = Column(String, default="PLACED")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


def init_db():
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()