import json
from pathlib import Path
from app.database import engine, SessionLocal, Base
from app.models import Restaurant, Dish

# Points to backend/data/ relative to this file
DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def seed_database():
    # Create tables if they don't exist yet
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        # Skip if already populated so re-running is safe
        if db.query(Restaurant).count() > 0:
            print("Database already seeded. Skipping.")
            return

        # Load and insert 120 restaurants with exact IDs (R001-R120)
        with open(DATA_DIR / "restaurants.json", "r", encoding="utf-8") as f:
            restaurants_data = json.load(f)
        restaurants = [Restaurant(**r) for r in restaurants_data]
        db.bulk_save_objects(restaurants)

        # Load and insert 3,000 dishes with exact IDs (D0001-D3000)
        with open(DATA_DIR / "dishes.json", "r", encoding="utf-8") as f:
            dishes_data = json.load(f)
        dishes = [Dish(**d) for d in dishes_data]
        db.bulk_save_objects(dishes)

        # Save both batches in one transaction
        db.commit()
        print(f"Seeded {len(restaurants)} restaurants and {len(dishes)} dishes successfully.")
    except Exception as e:
        db.rollback()
        raise e
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()