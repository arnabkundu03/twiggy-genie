import os
from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User

# 1. Secret key & algorithm for signing JWTs. Always pin ALGORITHM explicitly to prevent algorithm-confusion attacks.
SECRET_KEY = os.getenv("JWT_SECRET_KEY", "dev-only-change-me-in-production-twiggy-2026")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_HOURS = 24

# 2. Bcrypt password hashing context (never store plain-text passwords in DB)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# 3. Extracts "Authorization: Bearer <token>" from incoming HTTP headers
bearer_scheme = HTTPBearer(auto_error=False)

# 4. City center coordinates so /api/eval/token users (who only pass "city") still get realistic distance-based ETAs
CITY_COORDS = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Hyderabad": (17.3850, 78.4867),
    "Chennai": (13.0827, 80.2707),
    "Pune": (18.5204, 73.8567),
}


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(user_id: str) -> str:
    # "sub" (subject) is the standard JWT claim for user ID; "exp" enforces automatic expiry
    expire = datetime.now(timezone.utc) + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
    payload = {"sub": user_id, "exp": expire}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_token_to_user(token: str, db: Session) -> Optional[User]:
    """Reusable helper for BOTH FastAPI REST routes and the MCP server."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if not user_id:
            return None
    except JWTError:
        return None
    return db.query(User).filter(User.id == user_id).first()


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    # Rejects missing, malformed, expired, or forged Bearer tokens with 401 Unauthorized
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization Bearer token",
        )
    user = decode_token_to_user(credentials.credentials, db)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    return user