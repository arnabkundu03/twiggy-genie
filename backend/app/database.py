import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# Loads variables from a .env file into os.environ (keeps secrets out of Git)
load_dotenv()

# Local SQLite file for development; swap to Supabase/Neon Postgres URL in production
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./twiggy.db")

# SQLite needs check_same_thread=False because FastAPI handles requests across threads
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

# Engine = core connection pool to the database
engine = create_engine(DATABASE_URL, connect_args=connect_args)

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