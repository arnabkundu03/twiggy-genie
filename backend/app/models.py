import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column, String, Integer, Float, Boolean, DateTime, ForeignKey, JSON, Text
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    # Timezone-aware UTC timestamp avoids expiry bugs across servers
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    # UUID string stops users from guessing each other's IDs
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    name = Column(String, default="Twiggy User")

    # M1 Profile fields (also used by POST /api/eval/token)
    city = Column(String, nullable=False, default="Bengaluru")
    address = Column(String, nullable=False, default="MG Road, City Center")
    lat = Column(Float, nullable=False, default=12.9716)
    lng = Column(Float, nullable=False, default=77.5946)
    diet = Column(String, nullable=False, default="veg")  # veg | jain | eggetarian | nonveg
    allergens = Column(JSON, nullable=False, default=list)
    default_budget = Column(Integer, nullable=False, default=500)

    created_at = Column(DateTime(timezone=True), default=utcnow)

    cart_items = relationship("CartItem", back_populates="user", cascade="all, delete-orphan")
    orders = relationship("Order", back_populates="user", cascade="all, delete-orphan")


class Restaurant(Base):
    __tablename__ = "restaurants"

    # Keep exact dataset IDs: "R001" to "R120"
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False, index=True)
    city = Column(String, nullable=False, index=True)
    cuisine = Column(String, nullable=False, index=True)
    description = Column(Text, nullable=False, default="")
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    rating = Column(Float, nullable=False)
    open_hours = Column(String, nullable=False)
    is_open = Column(Boolean, nullable=False, default=True)
    price_band = Column(Integer, nullable=False)  # 1 to 4

    dishes = relationship("Dish", back_populates="restaurant")


class Dish(Base):
    __tablename__ = "dishes"

    # Keep exact dataset IDs: "D0001" to "D3000"
    id = Column(String, primary_key=True)
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False, index=True)
    name = Column(String, nullable=False, index=True)
    veg_type = Column(String, nullable=False)        # "veg", "egg", "nonveg"
    jain_friendly = Column(Boolean, nullable=False, default=False)
    spice_level = Column(Integer, nullable=False)    # 0 to 5
    allergens = Column(JSON, nullable=False, default=list)
    price = Column(Integer, nullable=False)          # in INR
    prep_minutes = Column(Integer, nullable=False)
    rating = Column(Float, nullable=False)

    restaurant = relationship("Restaurant", back_populates="dishes")


class CartItem(Base):
    __tablename__ = "cart_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    dish_id = Column(String, ForeignKey("dishes.id"), nullable=False)
    quantity = Column(Integer, nullable=False, default=1)

    user = relationship("User", back_populates="cart_items")
    dish = relationship("Dish")


class OrderConfirmation(Base):
    """
    Confirmation IDs live in the database, not in the LLM's output.
    preview_order creates a short-lived row; place_order requires an unused, unexpired match.
    """
    __tablename__ = "order_confirmations"

    id = Column(String, primary_key=True, default=lambda: f"CONF-{uuid.uuid4().hex[:10].upper()}")
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False)
    total_amount = Column(Integer, nullable=False)
    requires_high_value_confirm = Column(Boolean, nullable=False, default=False)
    cart_snapshot = Column(JSON, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Order(Base):
    __tablename__ = "orders"

    id = Column(String, primary_key=True, default=lambda: f"ORD-{uuid.uuid4().hex[:8].upper()}")
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False)
    items = Column(JSON, nullable=False)
    total_amount = Column(Integer, nullable=False)
    delivery_address = Column(String, nullable=False)
    eta_minutes = Column(Integer, nullable=False)
    status = Column(String, nullable=False, default="PLACED")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="orders")
    restaurant = relationship("Restaurant")