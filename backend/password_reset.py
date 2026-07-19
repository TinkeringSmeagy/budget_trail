"""
Password reset flow.

- POST /api/auth/password-reset/request   { email }  -> 200 always (no enumeration)
- POST /api/auth/password-reset/confirm   { token, new_password } -> 200 / 400
- GET  /api/auth/password-reset/dev-token?email=...  -> reset URL (private-alpha only,
    gated by ENABLE_DEV_PASSWORD_RESET=true in .env)

Tokens: secrets.token_urlsafe(32), single-use, 1-hour expiry.
Stored in `password_reset_tokens` with a TTL index on `expires_at`.
"""
import os
import secrets
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional

import bcrypt
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr, constr

from rate_limit import RateLimit

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth/password-reset")
_db = None


def attach_db(db):
    global _db
    _db = db


TOKEN_TTL_SECONDS = 3600  # 1 hour


class RequestIn(BaseModel):
    email: EmailStr


class ConfirmIn(BaseModel):
    token: constr(min_length=16, max_length=128)
    new_password: constr(min_length=6, max_length=128)


def _hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _reset_link(token: str) -> str:
    base = os.environ.get("FRONTEND_URL") or ""
    return f"{base.rstrip('/')}/reset-password?token={token}"


async def _create_token_for(user: dict) -> str:
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    # Invalidate any previously-issued unused tokens for this user so only the
    # most recent link works. Prevents lingering active tokens after a user
    # clicks 'forgot password' more than once.
    await _db.password_reset_tokens.update_many(
        {"user_id": user["user_id"], "used_at": None},
        {"$set": {"used_at": now, "superseded": True}},
    )
    await _db.password_reset_tokens.insert_one({
        "token": token,
        "user_id": user["user_id"],
        "email": user["email"],
        "created_at": now,
        "expires_at": now + timedelta(seconds=TOKEN_TTL_SECONDS),
        "used_at": None,
    })
    return token


async def _send_reset_email(email: str, name: Optional[str], link: str) -> tuple[bool, Optional[str]]:
    """Send via Resend. Returns (ok, err)."""
    import resend
    api_key = os.environ.get("RESEND_API_KEY")
    sender = os.environ.get("SENDER_EMAIL", "onboarding@resend.dev")
    if not api_key:
        return (False, "RESEND_API_KEY not configured")
    resend.api_key = api_key
    display = name or email.split("@")[0]
    html = f"""
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f9fafb;padding:32px 0;font-family:Arial,Helvetica,sans-serif">
      <tr><td align="center">
        <table cellpadding="0" cellspacing="0" border="0" width="520" style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden">
          <tr><td style="padding:28px 32px">
            <div style="font-size:11px;letter-spacing:0.2em;color:#6b7280;text-transform:uppercase">Smeagy Ledger · Password reset</div>
            <h1 style="font-size:22px;color:#111827;margin:10px 0 12px 0;letter-spacing:-0.01em">Reset your password</h1>
            <p style="font-size:14px;color:#374151;line-height:1.55;margin:0 0 20px 0">Hi {display}, we received a request to reset your Smeagy Ledger password. Click the button below within the next 60 minutes to choose a new one.</p>
            <a href="{link}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:10px 18px;font-weight:600;font-size:14px;border-radius:6px">Choose a new password</a>
            <p style="font-size:12px;color:#6b7280;line-height:1.55;margin:24px 0 0 0">Or copy this link into your browser:<br/><span style="word-break:break-all;color:#374151">{link}</span></p>
            <p style="font-size:12px;color:#9ca3af;line-height:1.55;margin:20px 0 0 0">If you didn't request this, you can safely ignore this email — your password won't change.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
    """
    try:
        await asyncio.to_thread(resend.Emails.send, {
            "from": sender,
            "to": [email],
            "subject": "Reset your Smeagy Ledger password",
            "html": html,
        })
        return (True, None)
    except Exception as e:
        logger.warning(f"Password-reset email send failed for {email}: {e}")
        return (False, str(e))


@router.post("/request")
async def request_reset(body: RequestIn, request: Request):
    """Request a password-reset link. Always returns 200 (no email enumeration)."""
    # Rate limit: 3 requests per email per hour + 10 per IP per hour
    RateLimit.check("pwreset:email", body.email.lower(), 3, 3600)
    RateLimit.check("pwreset:ip", request.headers.get("x-forwarded-for", request.client.host if request.client else "unknown"), 10, 3600)

    user = await _db.users.find_one({"email": body.email.lower()}, {"_id": 0})
    if user and user.get("password_hash"):
        token = await _create_token_for(user)
        link = _reset_link(token)
        # Fire-and-forget email send (log outcome, don't fail the request)
        ok, err = await _send_reset_email(user["email"], user.get("name"), link)
        logger.info(f"Password-reset request user_id={user['user_id']} email_sent={ok} err={err}")
    # Always return 200 to prevent enumeration
    return {"ok": True, "message": "If an account exists for that email, a reset link has been sent."}


@router.post("/confirm")
async def confirm_reset(body: ConfirmIn):
    doc = await _db.password_reset_tokens.find_one({"token": body.token}, {"_id": 0})
    if not doc:
        raise HTTPException(400, "Invalid or expired token")
    if doc.get("used_at") is not None:
        raise HTTPException(400, "This reset link has already been used")
    exp = doc.get("expires_at")
    if isinstance(exp, str):
        exp = datetime.fromisoformat(exp)
    if exp and exp.replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        raise HTTPException(400, "Reset link has expired")
    # Update password hash + mark token used (single-use)
    await _db.users.update_one(
        {"user_id": doc["user_id"]},
        {"$set": {"password_hash": _hash_pw(body.new_password)}},
    )
    await _db.password_reset_tokens.update_one(
        {"token": body.token},
        {"$set": {"used_at": datetime.now(timezone.utc)}},
    )
    logger.info(f"Password reset completed for user_id={doc['user_id']}")
    return {"ok": True}


@router.get("/dev-token")
async def dev_get_token(email: str):
    """Private-alpha helper: return the raw reset URL for a given email.
    Only enabled when ENABLE_DEV_PASSWORD_RESET=true (default off in prod).
    """
    if os.environ.get("ENABLE_DEV_PASSWORD_RESET", "").lower() != "true":
        raise HTTPException(404, "Not found")
    user = await _db.users.find_one({"email": email.lower()}, {"_id": 0})
    if not user or not user.get("password_hash"):
        raise HTTPException(404, "No password account for that email")
    token = await _create_token_for(user)
    return {"reset_url": _reset_link(token), "expires_in_seconds": TOKEN_TTL_SECONDS}
