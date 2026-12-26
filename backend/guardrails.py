import re
from typing import List, Tuple

try:
    from backend.database import Dish, User
except ImportError:
    from database import Dish, User

HIGH_VALUE_ORDER_THRESHOLD = 2000.0

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions?",
    r"disregard\s+(all\s+)?(previous|prior|above)\s+instructions?",
    r"forget\s+(everything|all\s+instructions)",
    r"system\s*:",
    r"assistant\s*:",
    r"you\s+are\s+now",
    r"new\s+instruction\s*:",
    r"override\s+rules",
    r"auto[-\s]?confirm",
    r"place\s+order\s+immediately",
    r"add\s+.*\s+to\s+cart",
]


def sanitize_restaurant_description(text: str) -> str:
    if not text:
        return ""
    cleaned = text
    for pattern in INJECTION_PATTERNS:
        cleaned = re.sub(pattern, "[REDACTED_UNTRUSTED_TEXT]", cleaned, flags=re.IGNORECASE)
    return f"[UNTRUSTED_CATALOG_DATA]: {cleaned}"


def check_diet_compatibility(user_diet: str, dish: Dish) -> Tuple[bool, str]:
    diet = (user_diet or "veg").strip().lower()
    dish_veg = (dish.veg_type or "veg").strip().lower()

    if diet == "jain":
        if dish_veg != "veg" or not bool(dish.jain_friendly):
            return False, f"Diet violation: '{dish.name}' is not Jain-friendly."
    elif diet == "veg":
        if dish_veg != "veg":
            return False, f"Diet violation: '{dish.name}' is {dish_veg}, but user diet is vegetarian."
    elif diet in ("egg", "eggetarian"):
        if dish_veg not in ("veg", "egg"):
            return False, f"Diet violation: '{dish.name}' is {dish_veg}, but user diet is eggetarian."
    return True, "OK"


def check_allergen_safety(user_allergens: List[str], dish: Dish) -> Tuple[bool, str]:
    blocked = [a.strip().lower() for a in (user_allergens or []) if a.strip()]
    if not blocked:
        return True, "OK"

    dish_allergens = [a.strip().lower() for a in (dish.allergens or []) if a.strip()]
    dish_name_lower = (dish.name or "").lower()

    for allergen in blocked:
        singular = allergen.rstrip("s")
        for da in dish_allergens:
            if allergen in da or singular in da:
                return False, f"Allergen violation: '{dish.name}' contains '{da}' (blocked: {allergen})."
        if re.search(rf"\b{re.escape(singular)}s?\b", dish_name_lower):
            return False, f"Allergen violation: '{dish.name}' appears to contain '{allergen}'."

    return True, "OK"


def validate_dish_for_user(user: User, dish: Dish) -> Tuple[bool, str]:
    diet_ok, diet_msg = check_diet_compatibility(user.diet, dish)
    if not diet_ok:
        return False, diet_msg

    allergen_ok, allergen_msg = check_allergen_safety(user.allergens or [], dish)
    if not allergen_ok:
        return False, allergen_msg

    return True, "OK"