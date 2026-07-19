"""
Authentication: JWT email/password + Emergent Google OAuth session bridging.
- POST /api/auth/register: email/password
- POST /api/auth/login: email/password
- POST /api/auth/session: exchanges Emergent session_id -> session_token cookie
- GET  /api/auth/me: current user (Bearer token OR session_token cookie)
- POST /api/auth/logout
"""
import os
import uuid
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional

import bcrypt
import jwt
import requests
from fastapi import APIRouter, HTTPException, Header, Response, Request, Cookie, Depends
from pydantic import BaseModel, EmailStr

from rate_limit import RateLimit

logger = logging.getLogger(__name__)

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGO = "HS256"
JWT_DAYS = 7

EMERGENT_AUTH_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"

router = APIRouter(prefix="/api/auth")
_db = None  # set by server.py


def attach_db(db):
    global _db
    _db = db


# ---------- Models ----------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    name: Optional[str] = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class SessionIn(BaseModel):
    session_id: str


class UserOut(BaseModel):
    user_id: str
    email: str
    name: Optional[str] = None
    picture: Optional[str] = None


# ---------- Helpers ----------
def _hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _verify_pw(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def _make_jwt(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(days=JWT_DAYS),
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def _decode_jwt(token: str) -> Optional[str]:
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        return data.get("sub")
    except Exception:
        return None


async def current_user(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None),
) -> dict:
    """Resolve user from Bearer JWT, session_token cookie, or Authorization Bearer session."""
    # 1) Bearer JWT (email/password flow)
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1]
        uid = _decode_jwt(token)
        if uid:
            doc = await _db.users.find_one({"user_id": uid}, {"_id": 0})
            if doc:
                return doc
        # If JWT decode failed, try as session_token
        session_token = session_token or token

    # 2) session_token (Emergent Google flow)
    if session_token:
        s = await _db.user_sessions.find_one({"session_token": session_token}, {"_id": 0})
        if s:
            exp = s.get("expires_at")
            if isinstance(exp, str):
                exp = datetime.fromisoformat(exp)
            if exp and exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp and exp < datetime.now(timezone.utc):
                raise HTTPException(401, "Session expired")
            doc = await _db.users.find_one({"user_id": s["user_id"]}, {"_id": 0})
            if doc:
                return doc

    raise HTTPException(401, "Not authenticated")


# ---------- Endpoints ----------
_REGISTER_LIMIT = int(os.environ.get("REGISTER_RATE_LIMIT_PER_HOUR", "5"))
_LOGIN_LIMIT = int(os.environ.get("LOGIN_RATE_LIMIT_PER_15MIN", "10"))


@router.post("/register", dependencies=[Depends(RateLimit("register", _REGISTER_LIMIT, 3600))])
async def register(body: RegisterIn):
    existing = await _db.users.find_one({"email": body.email.lower()}, {"_id": 0})
    if existing:
        raise HTTPException(400, "Email already registered")
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    await _db.users.insert_one({
        "user_id": user_id,
        "email": body.email.lower(),
        "name": body.name or body.email.split("@")[0],
        "password_hash": _hash_pw(body.password),
        "auth_provider": "password",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    token = _make_jwt(user_id)
    return {"token": token, "user": {"user_id": user_id, "email": body.email.lower(), "name": body.name}}


@router.post("/login", dependencies=[Depends(RateLimit("login", _LOGIN_LIMIT, 900))])
async def login(body: LoginIn):
    user = await _db.users.find_one({"email": body.email.lower()}, {"_id": 0})
    if not user or not user.get("password_hash"):
        raise HTTPException(401, "Invalid credentials")
    if not _verify_pw(body.password, user["password_hash"]):
        raise HTTPException(401, "Invalid credentials")
    token = _make_jwt(user["user_id"])
    return {
        "token": token,
        "user": {"user_id": user["user_id"], "email": user["email"], "name": user.get("name")},
    }


@router.post("/session")
async def emergent_session(body: SessionIn, response: Response):
    """Exchange Emergent session_id -> stored session_token (server-to-server)."""
    try:
        r = requests.get(
            EMERGENT_AUTH_URL,
            headers={"X-Session-ID": body.session_id},
            timeout=15,
        )
        if r.status_code != 200:
            raise HTTPException(401, "Invalid Emergent session_id")
        data = r.json()
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Emergent auth failed: {e}")
        raise HTTPException(502, "Auth provider unavailable")

    email = data["email"].lower()
    user = await _db.users.find_one({"email": email}, {"_id": 0})
    if not user:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await _db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": data.get("name"),
            "picture": data.get("picture"),
            "auth_provider": "google",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    else:
        user_id = user["user_id"]
        await _db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": data.get("name"), "picture": data.get("picture")}},
        )

    session_token = data["session_token"]
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await _db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at.isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
        max_age=60 * 60 * 24 * 7,
    )
    return {
        "user": {"user_id": user_id, "email": email, "name": data.get("name"), "picture": data.get("picture")},
    }


@router.get("/me", response_model=UserOut)
async def me(request: Request):
    user = await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )
    return UserOut(**{k: user.get(k) for k in ["user_id", "email", "name", "picture"]})


@router.post("/logout")
async def logout(response: Response, session_token: Optional[str] = Cookie(None)):
    if session_token:
        await _db.user_sessions.delete_many({"session_token": session_token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


@router.post("/demo", dependencies=[Depends(RateLimit("demo", 20, 3600))])
async def demo_login():
    """Sandbox login for public marketing landing page.

    Returns a JWT bound to the DEMO_EMAIL account (default: demo@example.com).
    That account is pre-seeded with sample transactions. If disabled via
    DEMO_LOGIN_ENABLED=false, this endpoint 404s.
    """
    if os.environ.get("DEMO_LOGIN_ENABLED", "true").lower() != "true":
        raise HTTPException(404, "Not found")
    demo_email = os.environ.get("DEMO_EMAIL", "demo@example.com").lower()
    user = await _db.users.find_one({"email": demo_email}, {"_id": 0})
    if not user:
        raise HTTPException(503, "Demo account is not provisioned. Ask an admin to seed it.")
    token = _make_jwt(user["user_id"])
    return {
        "token": token,
        "user": {"user_id": user["user_id"], "email": user["email"], "name": user.get("name")},
        "demo": True,
    }
