import asyncio
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.services.commerce import (
    add_to_cart_service,
    cancel_order_service,
    clear_cart_service,
    get_menu_service,
    place_order_service,
    preview_order_service,
    search_restaurants_service,
    simulate_order_lifecycle,
    track_order_service,
    view_cart_service,
)

router = APIRouter(prefix="/api", tags=["Commerce"])


class AddToCartRequest(BaseModel):
    dish_id: str
    quantity: int = 1


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    high_value_confirmed: bool = False


@router.get("/restaurants")
def search_restaurants(
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    query: Optional[str] = None,
    min_rating: Optional[float] = None,
    max_price: Optional[int] = None,
    max_eta_minutes: Optional[int] = None,
    veg_only: Optional[bool] = None,
    open_only: bool = True,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return search_restaurants_service(
        db, user, city, cuisine, query, min_rating, max_price, max_eta_minutes, veg_only, open_only
    )


@router.get("/restaurants/{restaurant_id}/menu")
def get_menu(
    restaurant_id: str,
    max_price: Optional[int] = None,
    min_spice: Optional[int] = None,
    max_spice: Optional[int] = None,
    max_eta_minutes: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_menu_service(db, user, restaurant_id, max_price, min_spice, max_spice, max_eta_minutes)


@router.get("/cart")
def view_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return view_cart_service(db, user)


@router.post("/cart/items")
def add_to_cart(
    req: AddToCartRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return add_to_cart_service(db, user, req.dish_id, req.quantity)


@router.delete("/cart")
def clear_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return clear_cart_service(db, user)


@router.post("/orders/preview")
def preview_order(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return preview_order_service(db, user)


@router.post("/orders")
async def place_order(
    req: PlaceOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = place_order_service(db, user, req.confirmation_id, req.high_value_confirmed)
    if "order_id" in result:
        # Kick off the M2 order-status simulator asynchronously
        asyncio.create_task(simulate_order_lifecycle(result["order_id"]))
    return result


@router.get("/orders/{order_id}")
def track_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return track_order_service(db, user, order_id)


@router.post("/orders/{order_id}/cancel")
def cancel_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return cancel_order_service(db, user, order_id)