import json
from pathlib import Path
from backend.database import SessionLocal, Restaurant, Dish, init_db

BASE_DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DATA_DIR = BASE_DATA_DIR if (BASE_DATA_DIR / "restaurants.json").exists() else BASE_DATA_DIR / "twiggy_genie_v1"


def seed_database():
    init_db()
    db = SessionLocal()
    try:
        existing = db.query(Restaurant).count()
        if existing > 0:
            print(f"Already seeded ({existing} restaurants found). Skipping.")
            return

        restaurants_data = json.loads((DATA_DIR / "restaurants.json").read_text(encoding="utf-8"))
        dishes_data = json.loads((DATA_DIR / "dishes.json").read_text(encoding="utf-8"))

        for r in restaurants_data:
            open_hours = r.get("open_hours", "09:00-23:00")
            if isinstance(open_hours, (dict, list)):
                open_hours = json.dumps(open_hours)
            db.add(Restaurant(
                id=r["id"],
                name=r["name"],
                city=r["city"],
                cuisine=r["cuisine"],
                description=r.get("description", ""),
                lat=float(r["lat"]),
                lng=float(r["lng"]),
                rating=float(r.get("rating", 4.0)),
                open_hours=str(open_hours),
                is_open=bool(r.get("is_open", True)),
                price_band=int(r.get("price_band", 2)),
            ))

        db.commit()

        for d in dishes_data:
            raw_allergens = d.get("allergens") or []
            if isinstance(raw_allergens, str):
                allergens = [a.strip().lower() for a in raw_allergens.split(";") if a.strip()]
            else:
                allergens = [str(a).strip().lower() for a in raw_allergens if str(a).strip()]

            db.add(Dish(
                id=d["id"],
                restaurant_id=d["restaurant_id"],
                name=d["name"],
                veg_type=str(d.get("veg_type", "veg")).lower(),
                jain_friendly=bool(d.get("jain_friendly", False)),
                spice_level=int(d.get("spice_level", 2)),
                allergens=allergens,
                price=float(d["price"]),
                prep_minutes=int(d.get("prep_minutes", 20)),
                rating=float(d.get("rating", 4.0)),
            ))

        db.commit()
        print(f"Seeded {len(restaurants_data)} restaurants and {len(dishes_data)} dishes successfully!")
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()