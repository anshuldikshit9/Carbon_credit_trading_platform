"""
Auth router — JWT + bcrypt + MongoDB
POST /api/auth/signup
POST /api/auth/login
POST /api/auth/refresh
GET  /api/auth/me
POST /api/auth/logout
"""
from __future__ import annotations
import logging, os, traceback, uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import ExpiredSignatureError, JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr, Field, validator

from database import Collections, get_db

logger   = logging.getLogger(__name__)
router   = APIRouter()
security = HTTPBearer(auto_error=False)

pwd_context = CryptContext(
    schemes=["bcrypt"], deprecated="auto",
    bcrypt__rounds=int(os.getenv("BCRYPT_ROUNDS", "12")),
)

JWT_SECRET = os.environ.get("JWT_SECRET", "").strip()
if not JWT_SECRET or JWT_SECRET == "change-me":
    raise RuntimeError("Set JWT_SECRET to a random secret before starting CarbonX")
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
ACCESS_MIN    = int(os.getenv("JWT_EXPIRY_MINUTES", "60"))
REFRESH_DAYS  = int(os.getenv("JWT_REFRESH_DAYS", "7"))


# ── Token helpers ─────────────────────────────────────────────────────────────

def _make_token(data: dict, delta: timedelta) -> str:
    return jwt.encode(
        {**data, "exp": datetime.now(timezone.utc) + delta,
         "iat": datetime.now(timezone.utc)},
        JWT_SECRET, algorithm=JWT_ALGORITHM,
    )

def _access(user_id: str, email: str) -> str:
    return _make_token({"sub": user_id, "email": email, "type": "access"},
                       timedelta(minutes=ACCESS_MIN))

def _refresh(user_id: str) -> str:
    return _make_token({"sub": user_id, "type": "refresh"},
                       timedelta(days=REFRESH_DAYS))

def _decode(token: str) -> dict:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except ExpiredSignatureError:
        raise HTTPException(401, {"success": False, "message": "Token expired.", "code": "TOKEN_EXPIRED"})
    except JWTError:
        raise HTTPException(401, {"success": False, "message": "Invalid token.", "code": "INVALID_TOKEN"})


# ── Auth dependency ───────────────────────────────────────────────────────────

async def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> dict:
    if not creds:
        raise HTTPException(401, {"success": False, "message": "Authorization header missing.", "code": "MISSING_TOKEN"},
                            headers={"WWW-Authenticate": "Bearer"})
    payload = _decode(creds.credentials)
    if payload.get("type") != "access":
        raise HTTPException(401, {"success": False, "message": "Wrong token type.", "code": "WRONG_TOKEN_TYPE"})
    user_id = payload.get("sub")
    db   = await get_db()
    user = await db[Collections.USERS].find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(401, {"success": False, "message": "User not found.", "code": "USER_NOT_FOUND"})
    return user


def require_roles(*roles: str):
    """Read staff privileges from the current database record on every request."""
    async def check(user: dict = Depends(get_current_user)) -> dict:
        if user.get("role", "trader") not in roles:
            raise HTTPException(403, "Insufficient permissions")
        return user
    return check


require_admin = require_roles("admin")
require_reviewer = require_roles("admin", "auditor")


# ── Models ────────────────────────────────────────────────────────────────────

class SignupRequest(BaseModel):
    name:     str      = Field(..., min_length=1, max_length=100)
    email:    EmailStr
    password: str      = Field(..., min_length=8, max_length=128)

    @validator("name")
    def strip_name(cls, v): return v.strip()

    @validator("password")
    def password_strength(cls, v):
        if not any(c.isupper() for c in v):
            raise ValueError("Password must have at least one uppercase letter")
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must have at least one digit")
        return v

class LoginRequest(BaseModel):
    email:    EmailStr
    password: str = Field(..., min_length=1)

class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=1)

class LogoutRequest(BaseModel):
    refresh_token: str = Field(..., min_length=1)


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/signup", status_code=201)
async def signup(req: SignupRequest):
    try:
        db          = await get_db()
        email_lower = req.email.lower()

        existing = await db[Collections.USERS].find_one({"email": email_lower})
        if existing:
            raise HTTPException(409, {"success": False, "message": "Email already registered.", "code": "EMAIL_TAKEN"})

        user_id = str(uuid.uuid4())
        now     = datetime.now(timezone.utc).isoformat()
        user    = {
            "id":             user_id,
            "name":           req.name.strip(),
            "email":          email_lower,
            "password_hash":  pwd_context.hash(req.password),
            "refresh_tokens": [],
            "created_at":     now,
            "updated_at":     now,
        }
        await db[Collections.USERS].insert_one(user)
        logger.info(f"Signup: {email_lower} ({user_id})")

        return {"success": True, "message": "Account created. You can now log in.",
                "user": {"id": user_id, "name": user["name"], "email": email_lower}}

    except HTTPException: raise
    except Exception as exc:
        logger.error(f"signup error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Signup failed.", "code": "SIGNUP_ERROR"})


@router.post("/login")
async def login(req: LoginRequest):
    try:
        db          = await get_db()
        email_lower = req.email.lower()
        user        = await db[Collections.USERS].find_one({"email": email_lower}, {"_id": 0})

        # Constant-time check prevents user-enumeration timing attack
        dummy = "$2b$12$invalidhashfortimingprotection0000000000000000000000000"
        stored_hash = user["password_hash"] if user else dummy
        pw_ok = pwd_context.verify(req.password, stored_hash)

        if not user or not pw_ok:
            raise HTTPException(401, {"success": False, "message": "Invalid email or password.", "code": "INVALID_CREDENTIALS"})

        user_id       = user["id"]
        access_token  = _access(user_id, user["email"])
        refresh_token = _refresh(user_id)

        # Keep last 5 refresh tokens (multi-device support)
        tokens = user.get("refresh_tokens", [])
        tokens.append(refresh_token)
        await db[Collections.USERS].update_one(
            {"id": user_id},
            {"$set": {"refresh_tokens": tokens[-5:], "last_login": datetime.now(timezone.utc).isoformat()}},
        )
        logger.info(f"Login: {email_lower}")

        return {
            "success":       True,
            "access_token":  access_token,
            "refresh_token": refresh_token,
            "token_type":    "Bearer",
            "expires_in":    ACCESS_MIN * 60,
            "user":          {"id": user_id, "name": user["name"], "email": user["email"]},
        }

    except HTTPException: raise
    except Exception as exc:
        logger.error(f"login error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Login failed.", "code": "LOGIN_ERROR"})


@router.post("/refresh")
async def refresh_token(req: RefreshRequest):
    try:
        payload = _decode(req.refresh_token)
        if payload.get("type") != "refresh":
            raise HTTPException(401, {"success": False, "message": "Wrong token type.", "code": "WRONG_TOKEN_TYPE"})

        user_id = payload.get("sub")
        db      = await get_db()
        user    = await db[Collections.USERS].find_one({"id": user_id}, {"_id": 0})
        if not user:
            raise HTTPException(401, {"success": False, "message": "User not found.", "code": "USER_NOT_FOUND"})
        if req.refresh_token not in user.get("refresh_tokens", []):
            raise HTTPException(401, {"success": False, "message": "Token revoked.", "code": "TOKEN_REVOKED"})

        new_access = _access(user_id, user["email"])
        return {"success": True, "access_token": new_access, "token_type": "Bearer", "expires_in": ACCESS_MIN * 60}

    except HTTPException: raise
    except Exception as exc:
        logger.error(f"refresh error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Refresh failed.", "code": "REFRESH_ERROR"})


@router.get("/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return {
        "success": True,
        "user": {
            "id":         current_user["id"],
            "name":       current_user["name"],
            "email":      current_user["email"],
            "created_at": current_user.get("created_at"),
            "last_login": current_user.get("last_login"),
        },
    }


@router.post("/logout")
async def logout(req: LogoutRequest, current_user: dict = Depends(get_current_user)):
    try:
        db = await get_db()
        tokens = [t for t in current_user.get("refresh_tokens", []) if t != req.refresh_token]
        await db[Collections.USERS].update_one(
            {"id": current_user["id"]}, {"$set": {"refresh_tokens": tokens}}
        )
        return {"success": True, "message": "Logged out successfully."}
    except Exception as exc:
        logger.error(f"logout error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Logout failed.", "code": "LOGOUT_ERROR"})
