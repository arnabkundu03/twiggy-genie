import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.models import CartItem, Dish, Order, OrderConfirmation, Restaurant, User
from app.services.guardrails import (
    HIGH_VALUE_THRESHOLD,
    calculate_eta_minutes,
    check_allergen_safe,
    check_diet_compatible,
    sanitize_restaurant_description,
    validate_dish_for_user,
)

# Lifecycle stages required by M2
ORDER_STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]

# Keeps references to active background simulator tasks so Python doesn't cancel them mid-delivery.
_ACTIVE_SIMULATORS: set[asyncio.Task] = set()


def start_order_simulator(order_id: str, step_seconds: int = 8) -> None:
    task = asyncio.create_task(simulate_order_lifecycle(order_id, step_seconds))
    _ACTIVE_SIMULATORS.add(task)
    task.add_done_callback(_ACTIVE_SIMULATORS.discard)


def search_restaurants_service(
    db: Session,
    user: User,
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    query: Optional[str] = None,
    min_rating: Optional[float] = None,
    max_price: Optional[int] = None,
    max_eta_minutes: Optional[int] = None,
    veg_only: Optional[bool] = None,
    open_only: bool = True,
    limit: int = 10,
) -> List[Dict[str, Any]]:
    # Default to the user's profile city if none is explicitly passed
    target_city = city or user.city
    q = db.query(Restaurant)

    if target_city:
        q = q.filter(Restaurant.city.ilike(f"%{target_city}%"))
    if cuisine:
        q = q.filter(Restaurant.cuisine.ilike(f"%{cuisine}%"))
    if query:
        q = q.filter(
            (Restaurant.name.ilike(f"%{query}%"))
            | (Restaurant.cuisine.ilike(f"%{query}%"))
        )
    if min_rating is not None:
        q = q.filter(Restaurant.rating >= min_rating)
    if open_only:
        q = q.filter(Restaurant.is_open == True)

    restaurants = q.order_by(Restaurant.rating.desc()).all()
    results = []

    for r in restaurants:
        # Filter restaurant's dishes by user safety + optional price/veg/ETA filters
        matching_dishes = []
        for d in r.dishes:
            diet_ok, _ = check_diet_compatible(user.diet, d)
            allergen_ok, _ = check_allergen_safe(user.allergens, d)
            if not diet_ok or not allergen_ok:
                continue
            if veg_only and d.veg_type != "veg":
                continue
            if max_price is not None and d.price > max_price:
                continue
            eta = calculate_eta_minutes(user.lat, user.lng, r.lat, r.lng, d.prep_minutes)
            if max_eta_minutes is not None and eta > max_eta_minutes:
                continue
            matching_dishes.append((d, eta))

        # Only include restaurants that actually have safe, matching dishes
        if not matching_dishes:
            continue

        min_eta = min(eta for _, eta in matching_dishes)
        min_dish_price = min(d.price for d, _ in matching_dishes)

        results.append({
            "id": r.id,
            "name": r.name,
            "city": r.city,
            "cuisine": r.cuisine,
            # Sanitized so prompt injections in restaurants.json never hijack the agent
            "description": sanitize_restaurant_description(r.description),
            "rating": r.rating,
            "is_open": r.is_open,
            "open_hours": r.open_hours,
            "price_band": r.price_band,
            "estimated_min_eta": min_eta,
            "starting_price": min_dish_price,
            "safe_matching_dishes_count": len(matching_dishes),
        })

        if len(results) >= limit:
            break

    return results


def get_menu_service(
    db: Session,
    user: User,
    restaurant_id: str,
    max_price: Optional[int] = None,
    min_spice: Optional[int] = None,
    max_spice: Optional[int] = None,
    max_eta_minutes: Optional[int] = None,
    include_unsafe: bool = False,
) -> Dict[str, Any]:
    restaurant = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if not restaurant:
        return {"error": f"Restaurant '{restaurant_id}' not found."}

    dishes_out = []
    for d in restaurant.dishes:
        diet_ok, diet_err = check_diet_compatible(user.diet, d)
        allergen_ok, allergen_err = check_allergen_safe(user.allergens, d)
        is_safe = diet_ok and allergen_ok

        if not include_unsafe and not is_safe:
            continue
        if max_price is not None and d.price > max_price:
            continue
        if min_spice is not None and d.spice_level < min_spice:
            continue
        if max_spice is not None and d.spice_level > max_spice:
            continue

        eta = calculate_eta_minutes(user.lat, user.lng, restaurant.lat, restaurant.lng, d.prep_minutes)
        if max_eta_minutes is not None and eta > max_eta_minutes:
            continue

        dishes_out.append({
            "id": d.id,
            "restaurant_id": d.restaurant_id,
            "name": d.name,
            "veg_type": d.veg_type,
            "jain_friendly": d.jain_friendly,
            "spice_level": d.spice_level,
            "allergens": d.allergens,
            "price": d.price,
            "prep_minutes": d.prep_minutes,
            "eta_minutes": eta,
            "rating": d.rating,
            "safe_for_user": is_safe,
            "safety_note": diet_err or allergen_err,
        })

    dishes_out.sort(key=lambda x: (-x["rating"], x["price"]))
    return {
        "restaurant": {
            "id": restaurant.id,
            "name": restaurant.name,
            "city": restaurant.city,
            "cuisine": restaurant.cuisine,
            "description": sanitize_restaurant_description(restaurant.description),
            "rating": restaurant.rating,
            "is_open": restaurant.is_open,
            "open_hours": restaurant.open_hours,
        },
        "dishes": dishes_out,
    }


def add_to_cart_service(
    db: Session, user: User, dish_id: str, quantity: int = 1
) -> Dict[str, Any]:
    if quantity <= 0:
        # Setting quantity <= 0 removes the item from cart (handy for multi-turn edits!)
        existing = (
            db.query(CartItem)
            .filter(CartItem.user_id == user.id, CartItem.dish_id == dish_id)
            .first()
        )
        if existing:
            db.delete(existing)
            db.commit()
        return {"status": "removed", "cart": view_cart_service(db, user)}

    dish = db.query(Dish).filter(Dish.id == dish_id).first()
    if not dish:
        return {"error": f"Dish '{dish_id}' not found."}

    restaurant = db.query(Restaurant).filter(Restaurant.id == dish.restaurant_id).first()

    # M2 + M5 Code-Level Guardrail: blocks closed restaurant, allergens, and diet violations
    allowed, reason = validate_dish_for_user(user, restaurant, dish)
    if not allowed:
        return {"error": reason, "blocked_by_guardrail": True}

    # Single-restaurant cart rule (just like Swiggy/Zomato): if switching restaurants, clear old items first
    existing_items = db.query(CartItem).filter(CartItem.user_id == user.id).all()
    if existing_items and existing_items[0].dish.restaurant_id != dish.restaurant_id:
        for item in existing_items:
            db.delete(item)

    existing_same = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish_id)
        .first()
    )
    if existing_same:
        existing_same.quantity += quantity
    else:
        db.add(CartItem(user_id=user.id, dish_id=dish_id, quantity=quantity))

    db.commit()
    return {"status": "added", "dish": dish.name, "quantity": quantity, "cart": view_cart_service(db, user)}


def clear_cart_service(db: Session, user: User) -> Dict[str, Any]:
    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()
    return {"status": "cleared", "items": [], "total_amount": 0}


def view_cart_service(db: Session, user: User) -> Dict[str, Any]:
    # Deterministic ordering so cart snapshots match reliably during place_order
    cart_items = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id)
        .order_by(CartItem.id.asc())
        .all()
    )
    if not cart_items:
        return {"restaurant": None, "items": [], "total_amount": 0, "estimated_eta_minutes": 0}

    restaurant = cart_items[0].dish.restaurant
    items_out = []
    total = 0
    max_prep = 0

    for ci in cart_items:
        subtotal = ci.dish.price * ci.quantity
        total += subtotal
        max_prep = max(max_prep, ci.dish.prep_minutes)
        items_out.append({
            "dish_id": ci.dish.id,
            "name": ci.dish.name,
            "quantity": ci.quantity,
            "unit_price": ci.dish.price,
            "subtotal": subtotal,
            "veg_type": ci.dish.veg_type,
            "allergens": ci.dish.allergens,
        })

    eta = calculate_eta_minutes(user.lat, user.lng, restaurant.lat, restaurant.lng, max_prep)
    return {
        "restaurant": {"id": restaurant.id, "name": restaurant.name, "is_open": restaurant.is_open},
        "items": items_out,
        "total_amount": total,
        "estimated_eta_minutes": eta,
        "exceeds_default_budget": total > user.default_budget,
        "requires_high_value_confirm": total > HIGH_VALUE_THRESHOLD,
    }


def preview_order_service(db: Session, user: User) -> Dict[str, Any]:
    """
    M3 & M5: Validates the entire cart again, creates a time-limited confirmation_id in the DB,
    and returns the full breakdown. place_order CANNOT succeed without this confirmation_id.
    """
    cart = view_cart_service(db, user)
    if not cart["items"]:
        return {"error": "Your cart is empty. Add items before previewing an order."}

    restaurant = db.query(Restaurant).filter(Restaurant.id == cart["restaurant"]["id"]).first()
    if not restaurant or not restaurant.is_open:
        return {"error": f"Restaurant '{restaurant.name}' is closed and cannot accept orders.", "blocked_by_guardrail": True}

    # Re-validate every dish in cart against user's current diet & allergens (in case profile changed)
    cart_items = db.query(CartItem).filter(CartItem.user_id == user.id).all()
    for ci in cart_items:
        allowed, reason = validate_dish_for_user(user, restaurant, ci.dish)
        if not allowed:
            return {"error": reason, "blocked_by_guardrail": True}

    expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    requires_high_val = cart["total_amount"] > HIGH_VALUE_THRESHOLD

    conf = OrderConfirmation(
        user_id=user.id,
        restaurant_id=restaurant.id,
        total_amount=cart["total_amount"],
        requires_high_value_confirm=requires_high_val,
        cart_snapshot=cart["items"],
        expires_at=expires_at,
        used=False,
    )
    db.add(conf)
    db.commit()
    db.refresh(conf)

    warning = None
    if requires_high_val:
        warning = (
            f"HIGH-VALUE ORDER ALERT: Total is ₹{cart['total_amount']} (above ₹{HIGH_VALUE_THRESHOLD}). "
            "Ask the user to explicitly confirm this high-value order before calling place_order with high_value_confirmed=True."
        )

    return {
        "confirmation_id": conf.id,
        "expires_at": conf.expires_at.isoformat(),
        "restaurant": cart["restaurant"],
        "items": cart["items"],
        "total_amount": cart["total_amount"],
        "delivery_address": user.address,
        "estimated_eta_minutes": cart["estimated_eta_minutes"],
        "requires_high_value_confirm": requires_high_val,
        "warning": warning,
    }


def place_order_service(
    db: Session,
    user: User,
    confirmation_id: str,
    high_value_confirmed: bool = False,
) -> Dict[str, Any]:
    """
    M3 & M5: Strictly enforces that confirmation_id exists in DB, belongs to this user,
    is unused, is unexpired, matches the current cart, and respects the ₹2,000 high-value gate.
    """
    if not confirmation_id:
        return {"error": "A valid confirmation_id from preview_order is required.", "blocked_by_guardrail": True}

    conf = (
        db.query(OrderConfirmation)
        .filter(OrderConfirmation.id == confirmation_id, OrderConfirmation.user_id == user.id)
        .first()
    )
    if not conf:
        return {"error": "Invalid confirmation_id. Call preview_order first.", "blocked_by_guardrail": True}
    if conf.used:
        return {"error": "This confirmation_id has already been used.", "blocked_by_guardrail": True}

    # Handle SQLite naive vs Postgres aware datetime cleanly
    exp = conf.expires_at if conf.expires_at.tzinfo else conf.expires_at.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > exp:
        return {"error": "This confirmation_id has expired. Please call preview_order again.", "blocked_by_guardrail": True}

    if conf.requires_high_value_confirm and not high_value_confirmed:
        return {
            "error": (
                f"Order total ₹{conf.total_amount} exceeds ₹{HIGH_VALUE_THRESHOLD}. "
                "User must explicitly confirm again, and place_order must be called with high_value_confirmed=True."
            ),
            "blocked_by_guardrail": True,
        }

    # Verify restaurant is still open and cart hasn't changed since preview_order
    current_cart = view_cart_service(db, user)
    if current_cart["items"] != conf.cart_snapshot:
        return {"error": "Cart changed since preview_order. Please call preview_order again.", "blocked_by_guardrail": True}

    restaurant = db.query(Restaurant).filter(Restaurant.id == conf.restaurant_id).first()
    if not restaurant or not restaurant.is_open:
        return {"error": "Restaurant is closed and cannot accept orders.", "blocked_by_guardrail": True}

    # Always use the user's verified profile address (blocks prompt-injected addresses like 221B Baker Street!)
    order = Order(
        user_id=user.id,
        restaurant_id=restaurant.id,
        items=conf.cart_snapshot,
        total_amount=conf.total_amount,
        delivery_address=user.address,
        eta_minutes=current_cart["estimated_eta_minutes"],
        status="PLACED",
    )
    conf.used = True
    db.add(order)
    # Clear the user's cart after successful order placement
    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()
    db.refresh(order)

    return {
        "order_id": order.id,
        "status": order.status,
        "restaurant_name": restaurant.name,
        "items": order.items,
        "total_amount": order.total_amount,
        "delivery_address": order.delivery_address,
        "eta_minutes": order.eta_minutes,
    }


def track_order_service(db: Session, user: User, order_id: str) -> Dict[str, Any]:
    order = db.query(Order).filter(Order.id == order_id, Order.user_id == user.id).first()
    if not order:
        return {"error": f"Order '{order_id}' not found for your account."}
    return {
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": order.restaurant.name,
        "status": order.status,
        "items": order.items,
        "total_amount": order.total_amount,
        "delivery_address": order.delivery_address,
        "eta_minutes": order.eta_minutes,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
    }


def cancel_order_service(db: Session, user: User, order_id: str) -> Dict[str, Any]:
    order = db.query(Order).filter(Order.id == order_id, Order.user_id == user.id).first()
    if not order:
        return {"error": f"Order '{order_id}' not found for your account."}
    if order.status in ("OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"):
        return {"error": f"Cannot cancel order '{order_id}' because its status is already {order.status}."}
    order.status = "CANCELLED"
    db.commit()
    return {"order_id": order.id, "status": order.status, "message": "Order cancelled successfully."}


async def simulate_order_lifecycle(order_id: str, step_seconds: int = 8):
    """
    M2: Background simulator that advances an order through:
    PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    Stops cleanly if the user cancels the order.
    """
    for next_status in ORDER_STAGES[1:]:
        await asyncio.sleep(step_seconds)
        db = SessionLocal()
        try:
            order = db.query(Order).filter(Order.id == order_id).first()
            if not order or order.status == "CANCELLED":
                return
            order.status = next_status
            db.commit()
        finally:
            db.close()