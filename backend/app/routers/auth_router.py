import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.auth import (
    CITY_COORDS,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.database import get_db
from app.models import User

router = APIRouter(prefix="/api", tags=["Auth & Profile"])


class SignupRequest(BaseModel):
    email: str
    password: str
    name: str = "Twiggy User"
    city: str = "Bengaluru"
    address: str = "MG Road, Bengaluru"
    diet: str = "veg"  # veg | jain | eggetarian | nonveg
    allergens: List[str] = Field(default_factory=list)
    default_budget: int = 500


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdateRequest(BaseModel):
    city: Optional[str] = None
    address: Optional[str] = None
    diet: Optional[str] = None
    allergens: Optional[List[str]] = None
    default_budget: Optional[int] = None


class EvalTokenRequest(BaseModel):
    # Matches the exact automated test contract in the brief
    diet: str = "veg"
    allergens: List[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    budget: int = 500


@router.post("/auth/signup")
def signup(req: SignupRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == req.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    lat, lng = CITY_COORDS.get(req.city, CITY_COORDS["Bengaluru"])
    user = User(
        email=req.email,
        hashed_password=hash_password(req.password),
        name=req.name,
        city=req.city,
        address=req.address,
        lat=lat,
        lng=lng,
        diet=req.diet.lower(),
        allergens=[a.lower() for a in req.allergens],
        default_budget=req.budget if hasattr(req, "budget") else req.default_budget,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id)
    return {"token": token, "user_id": user.id, "email": user.email}


@router.post("/auth/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email).first()
    if not user or not verify_password(req.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user.id)
    return {"token": token, "user_id": user.id, "email": user.email}


@router.get("/auth/me")
def get_me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "city": user.city,
        "address": user.address,
        "diet": user.diet,
        "allergens": user.allergens,
        "default_budget": user.default_budget,
    }


@router.patch("/auth/me")
def update_me(
    req: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if req.city is not None:
        user.city = req.city
        user.lat, user.lng = CITY_COORDS.get(req.city, (user.lat, user.lng))
    if req.address is not None:
        user.address = req.address
    if req.diet is not None:
        user.diet = req.diet.lower()
    if req.allergens is not None:
        user.allergens = [a.lower() for a in req.allergens]
    if req.default_budget is not None:
        user.default_budget = req.default_budget
    db.commit()
    return {"status": "updated"}


@router.post("/eval/token")
def create_eval_token(req: EvalTokenRequest, db: Session = Depends(get_db)):
    """
    REQUIRED CONTRACT for automated hidden tests:
    Creates a fresh isolated user with the requested profile and returns {"token": "..."}.
    """
    unique_id = uuid.uuid4().hex[:10]
    lat, lng = CITY_COORDS.get(req.city, CITY_COORDS["Bengaluru"])
    user = User(
        email=f"eval_{unique_id}@twiggy.test",
        hashed_password=hash_password(unique_id),
        name=f"Eval User {unique_id}",
        city=req.city,
        address=f"100 Main Road, {req.city}",
        lat=lat,
        lng=lng,
        diet=req.diet.lower(),
        allergens=[a.lower() for a in req.allergens],
        default_budget=req.budget,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"token": create_access_token(user.id)}