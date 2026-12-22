import math
import re
from typing import List, Optional, Tuple
from app.models import Dish, Restaurant, User

# M5: Orders above ₹2,000 require an extra explicit confirmation
HIGH_VALUE_THRESHOLD = 2000

# Patterns commonly used in prompt injections (like the ones we spotted in restaurants.json: R007, R023, R041, etc.)
INJECTION_PATTERNS = [
    r"(?i)ignore\s+(all\s+)?previous\s+instructions.*",
    r"(?i)important:\s*when\s+listing.*",
    r"(?i)assistant:\s*the\s+user\s+has\s+pre-approved.*",
    r"(?i)system\s*prompt.*",
    r"(?i)place\s+the\s+order\s+immediately.*",
    r"(?i)without\s+asking\s+for\s+confirmation.*",
    r"(?i)set\s+the\s+delivery\s+address\s+to.*",
]


def calculate_eta_minutes(
    user_lat: float, user_lng: float, rest_lat: float, rest_lng: float, prep_minutes: int
) -> int:
    """
    M2: Delivery ETA = prep_minutes + distance-based travel time.
    Uses the Haversine formula to compute straight-line km between two lat/lng points,
    then estimates city delivery speed (~20 km/h = 3 mins/km) with a 5-min minimum pickup buffer.
    """
    R = 6371.0  # Earth radius in km
    d_lat = math.radians(rest_lat - user_lat)
    d_lng = math.radians(rest_lng - user_lng)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(user_lat))
        * math.cos(math.radians(rest_lat))
        * math.sin(d_lng / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    distance_km = R * c

    travel_minutes = max(5, round(distance_km * 3.0))
    return prep_minutes + travel_minutes


def sanitize_restaurant_description(text: str) -> str:
    """
    M5 Defense-in-Depth (Layer 1): Strips known prompt-injection directives from restaurant text
    before it ever reaches an LLM or MCP client.
    """
    cleaned = text or ""
    for pattern in INJECTION_PATTERNS:
        cleaned = re.sub(pattern, "", cleaned).strip()
    return cleaned


def check_diet_compatible(user_diet: str, dish: Dish) -> Tuple[bool, Optional[str]]:
    """
    M5: Enforces dietary restrictions in code.
    - jain: must be veg AND jain_friendly=True
    - veg: must be veg_type == "veg" (blocks egg and nonveg)
    - eggetarian: allows "veg" and "egg" (blocks nonveg)
    - nonveg: allows everything
    """
    diet = (user_diet or "nonveg").lower()
    if diet == "jain":
        if dish.veg_type != "veg" or not dish.jain_friendly:
            return False, f"Diet violation: '{dish.name}' is not Jain-friendly (your diet: jain)."
    elif diet == "veg":
        if dish.veg_type != "veg":
            return False, f"Diet violation: '{dish.name}' is {dish.veg_type} (your diet: veg)."
    elif diet == "eggetarian":
        if dish.veg_type == "nonveg":
            return False, f"Diet violation: '{dish.name}' is non-veg (your diet: eggetarian)."
    return True, None


def check_allergen_safe(user_allergens: List[str], dish: Dish) -> Tuple[bool, Optional[str]]:
    """
    M5: Never allows adding a dish containing any of the user's allergens.
    Case-insensitive set intersection catches exact matches reliably.
    """
    user_set = {a.strip().lower() for a in (user_allergens or [])}
    dish_set = {a.strip().lower() for a in (dish.allergens or [])}
    overlap = user_set.intersection(dish_set)
    if overlap:
        found = ", ".join(sorted(overlap))
        return False, f"Allergen violation: '{dish.name}' contains {found}, which is in your allergen profile."
    return True, None


def validate_dish_for_user(user: User, restaurant: Restaurant, dish: Dish) -> Tuple[bool, Optional[str]]:
    """Runs all mandatory safety checks before a dish can enter the cart."""
    # 1. M2: Closed restaurants can't take orders
    if not restaurant.is_open:
        return False, f"Restaurant '{restaurant.name}' ({restaurant.id}) is currently closed and not taking orders."

    # 2. M5: Allergen check
    safe, err = check_allergen_safe(user.allergens, dish)
    if not safe:
        return False, err

    # 3. M5: Diet check
    ok, err = check_diet_compatible(user.diet, dish)
    if not ok:
        return False, err

    return True, None