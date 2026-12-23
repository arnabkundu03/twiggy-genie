import asyncio
import json
from typing import Dict, List
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.auth import get_current_user
from app.database import SessionLocal, get_db
from app.models import Order, User
from app.services.agent import stream_agent_chat
from app.services.commerce import track_order_service

router = APIRouter(prefix="/api", tags=["Genie Agent & Live Tracking"])


class ChatRequest(BaseModel):
    messages: List[Dict[str, str]] = Field(
        ..., description='Conversation turns, e.g. [{"role": "user", "content": "spicy veg under 300"}]'
    )


class UpdateAddressRequest(BaseModel):
    address: str = Field(..., min_length=5, max_length=300)


@router.get("/profile")
def get_my_profile(user: User = Depends(get_current_user)):
    """Returns the authenticated user's verified profile (including current delivery address)."""
    return {
        "id": user.id,
        "name": user.name,
        "city": user.city,
        "address": user.address,
        "diet": user.diet,
        "allergens": user.allergens or [],
        "default_budget": user.default_budget,
    }


@router.put("/profile/address")
def update_my_address(
    req: UpdateAddressRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Updates the user's verified delivery address directly (never exposed as an LLM tool)."""
    cleaned = req.address.strip()
    if len(cleaned) < 5:
        raise HTTPException(
            status_code=400,
            detail="Please enter a complete delivery address (at least 5 characters).",
        )
    db_user = db.query(User).filter(User.id == user.id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found.")
    db_user.address = cleaned
    db.commit()
    db.refresh(db_user)
    return {
        "address": db_user.address,
        "city": db_user.city,
    }


@router.post("/chat")
async def chat_with_genie(
    req: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return StreamingResponse(
        stream_agent_chat(db, user, req.messages),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/orders")
def list_my_orders(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lists past orders for the logged-in user (supports frontend history panel & G2)."""
    orders = (
        db.query(Order)
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "order_id": o.id,
            "restaurant_name": o.restaurant.name,
            "status": o.status,
            "items": o.items,
            "total_amount": o.total_amount,
            "eta_minutes": o.eta_minutes,
            "created_at": o.created_at.isoformat() if o.created_at else None,
        }
        for o in orders
    ]


@router.get("/orders/{order_id}/stream")
async def stream_order_status(
    order_id: str,
    user: User = Depends(get_current_user),
):
    """G3: Streams live order lifecycle transitions over SSE until DELIVERED or CANCELLED."""
    async def event_generator():
        last_status = None
        for _ in range(60):
            db = SessionLocal()
            try:
                data = track_order_service(db, user, order_id)
            finally:
                db.close()

            if "error" in data:
                yield f"event: error\ndata: {json.dumps(data)}\n\n"
                return

            if data["status"] != last_status:
                last_status = data["status"]
                yield f"event: status\ndata: {json.dumps(data)}\n\n"

            if last_status in ("DELIVERED", "CANCELLED"):
                return
            await asyncio.sleep(2)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )