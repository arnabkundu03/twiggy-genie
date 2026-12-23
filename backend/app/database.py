import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# Loads variables from a .env file into os.environ (keeps secrets out of Git)
load_dotenv()

# Local SQLite file for development; swap to Supabase/Neon Postgres URL in production
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./twiggy.db").strip().strip('"').strip("'")

# SQLAlchemy 2.1 defaults postgresql:// to psycopg (v3), while this project uses psycopg2-binary
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg2://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)

is_sqlite = DATABASE_URL.startswith("sqlite")

# SQLite needs check_same_thread=False because FastAPI handles requests across threads
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine_kwargs = {"connect_args": connect_args}

if not is_sqlite:
    # Handles idle connection drops common on free/serverless Postgres (Supabase/Neon)
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300

# Engine = core connection pool to the database
engine = create_engine(DATABASE_URL, **engine_kwargs)

# SessionLocal = factory that creates a fresh DB session per request
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class all table models inherit from
Base = declarative_base()

# FastAPI dependency: opens a DB session and closes it when the request finishes
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()