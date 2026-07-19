"""
Shareable read-only dashboard links.

Workflow:
- Pro user creates a share link (token = uuid4 hex). Default expiry 30 days.
- User can extend, revoke, regenerate token.
- Accountant uses /share/{token} (no auth) to view read-only ledger + P&L + spending.
- Accountant can request an extension (POST /share/{token}/extension with comment + requested_days).
- User reviews extension requests and approves/rejects (POST /api/shares/{id}/extensions/{ext_id}/(approve|reject)).
- Accountant can download CSV/PDF via /share/{token}/export.{csv,pdf}.
"""
import os
import io
import csv
import uuid
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Request, Query, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from encryption import decrypt_str, decrypt_float
from categorize import CATEGORIES
import subscription as subscription_module
import spending as spending_module

logger = logging.getLogger(__name__)

# Two routers:
# - /api/shares (auth, user manages their shares + extension requests)
# - /api/share/{token} (public, accountant views read-only data)
mgmt_router = APIRouter(prefix="/api/shares")
public_router = APIRouter(prefix="/api/share")

_db = None


def attach_db(db):
    global _db
    _db = db


# ---------- Models ----------
class CreateShareIn(BaseModel):
    name: Optional[str] = None
    expires_in_days: int = Field(30, ge=1, le=365)
    allow_download: bool = True


class ExtendShareIn(BaseModel):
    additional_days: int = Field(..., ge=1, le=365)


class ExtensionRequestIn(BaseModel):
    requested_days: int = Field(..., ge=1, le=365)
    justification: str = Field(..., min_length=3, max_length=2000)
    requester_name: Optional[str] = None
    requester_email: Optional[str] = None


# ---------- Helpers ----------
async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


async def _require_pro(request: Request) -> dict:
    user = await _user(request)
    status = await subscription_module.is_pro(user["user_id"])
    if not status["active"]:
        raise HTTPException(402, "Pro subscription required for shared dashboard")
    return user


def _doc_to_public(d: dict) -> dict:
    return {
        "id": d["id"],
        "name": d.get("name"),
        "token": d["token"],
        "allow_download": d.get("allow_download", True),
        "expires_at": d.get("expires_at"),
        "revoked": d.get("revoked", False),
        "created_at": d.get("created_at"),
        "view_count": d.get("view_count", 0),
        "last_viewed_at": d.get("last_viewed_at"),
    }


def _is_active(share: dict) -> bool:
    if share.get("revoked"):
        return False
    exp = share.get("expires_at")
    if not exp:
        return False
    try:
        exp_dt = datetime.fromisoformat(exp) if isinstance(exp, str) else exp
        if exp_dt.tzinfo is None:
            exp_dt = exp_dt.replace(tzinfo=timezone.utc)
        return exp_dt > datetime.now(timezone.utc)
    except Exception:
        return False


async def _resolve_share_or_404(token: str) -> dict:
    share = await _db.shares.find_one({"token": token}, {"_id": 0})
    if not share:
        raise HTTPException(404, "Share link not found")
    if not _is_active(share):
        # Allow read of metadata for the extension-request UI, but block data endpoints
        return share
    return share


# ============================================================
# Management endpoints (authenticated user)
# ============================================================
@mgmt_router.get("")
async def list_shares(request: Request):
    user = await _user(request)
    rows = await _db.shares.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(length=200)
    out = []
    for r in rows:
        item = _doc_to_public(r)
        item["pending_extensions"] = await _db.share_extensions.count_documents(
            {"share_id": r["id"], "status": "pending"}
        )
        out.append(item)
    return out


@mgmt_router.post("")
async def create_share(body: CreateShareIn, request: Request):
    user = await _require_pro(request)
    token = uuid.uuid4().hex + uuid.uuid4().hex[:8]  # 40-char token
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=body.expires_in_days)
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "owner_email": user["email"],
        "name": body.name or "Shared dashboard",
        "token": token,
        "allow_download": bool(body.allow_download),
        "expires_at": expires_at.isoformat(),
        "revoked": False,
        "view_count": 0,
        "last_viewed_at": None,
        "created_at": now.isoformat(),
    }
    await _db.shares.insert_one(doc)
    return _doc_to_public(doc)


@mgmt_router.post("/{share_id}/extend")
async def extend_share(share_id: str, body: ExtendShareIn, request: Request):
    user = await _require_pro(request)
    share = await _db.shares.find_one(
        {"id": share_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not share:
        raise HTTPException(404, "Share not found")
    cur = share.get("expires_at")
    cur_dt = datetime.fromisoformat(cur) if isinstance(cur, str) else cur
    if cur_dt.tzinfo is None:
        cur_dt = cur_dt.replace(tzinfo=timezone.utc)
    base = max(cur_dt, datetime.now(timezone.utc))
    new_exp = base + timedelta(days=body.additional_days)
    await _db.shares.update_one(
        {"id": share_id},
        {"$set": {"expires_at": new_exp.isoformat(), "revoked": False}},
    )
    share = await _db.shares.find_one({"id": share_id}, {"_id": 0})
    return _doc_to_public(share)


@mgmt_router.post("/{share_id}/revoke")
async def revoke_share(share_id: str, request: Request):
    user = await _user(request)
    res = await _db.shares.update_one(
        {"id": share_id, "user_id": user["user_id"]},
        {"$set": {"revoked": True}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Share not found")
    return {"ok": True}


@mgmt_router.delete("/{share_id}")
async def delete_share(share_id: str, request: Request):
    user = await _user(request)
    res = await _db.shares.delete_one({"id": share_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Share not found")
    await _db.share_extensions.delete_many({"share_id": share_id})
    return {"ok": True}


@mgmt_router.get("/{share_id}/extensions")
async def list_extensions(share_id: str, request: Request):
    user = await _user(request)
    share = await _db.shares.find_one(
        {"id": share_id, "user_id": user["user_id"]}, {"_id": 0, "id": 1}
    )
    if not share:
        raise HTTPException(404, "Share not found")
    rows = await _db.share_extensions.find(
        {"share_id": share_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(length=100)
    return rows


@mgmt_router.post("/{share_id}/extensions/{ext_id}/approve")
async def approve_extension(share_id: str, ext_id: str, request: Request):
    user = await _require_pro(request)
    share = await _db.shares.find_one(
        {"id": share_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not share:
        raise HTTPException(404, "Share not found")
    ext = await _db.share_extensions.find_one(
        {"id": ext_id, "share_id": share_id}, {"_id": 0}
    )
    if not ext:
        raise HTTPException(404, "Extension request not found")
    if ext.get("status") != "pending":
        raise HTTPException(400, f"Already {ext['status']}")

    cur = share.get("expires_at")
    cur_dt = datetime.fromisoformat(cur) if isinstance(cur, str) else cur
    if cur_dt.tzinfo is None:
        cur_dt = cur_dt.replace(tzinfo=timezone.utc)
    base = max(cur_dt, datetime.now(timezone.utc))
    new_exp = base + timedelta(days=ext["requested_days"])
    now = datetime.now(timezone.utc)
    await _db.shares.update_one(
        {"id": share_id},
        {"$set": {"expires_at": new_exp.isoformat(), "revoked": False}},
    )
    await _db.share_extensions.update_one(
        {"id": ext_id},
        {"$set": {"status": "approved", "reviewed_at": now.isoformat()}},
    )
    return {"ok": True, "expires_at": new_exp.isoformat()}


@mgmt_router.post("/{share_id}/extensions/{ext_id}/reject")
async def reject_extension(share_id: str, ext_id: str, request: Request):
    user = await _user(request)
    # Verify ownership FIRST before any state change
    share = await _db.shares.find_one(
        {"id": share_id, "user_id": user["user_id"]}, {"_id": 0, "id": 1}
    )
    if not share:
        raise HTTPException(404, "Share not found")
    res = await _db.share_extensions.update_one(
        {"id": ext_id, "share_id": share_id},
        {"$set": {"status": "rejected", "reviewed_at": datetime.now(timezone.utc).isoformat()}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Extension request not found")
    return {"ok": True}


# ============================================================
# Public endpoints (accessed by accountant via token, no auth)
# ============================================================
async def _record_view(share: dict):
    await _db.shares.update_one(
        {"id": share["id"]},
        {
            "$set": {"last_viewed_at": datetime.now(timezone.utc).isoformat()},
            "$inc": {"view_count": 1},
        },
    )


@public_router.get("/{token}/info")
async def share_info(token: str):
    """Always returns metadata so the extension-request flow works even after expiry."""
    share = await _db.shares.find_one({"token": token}, {"_id": 0})
    if not share:
        raise HTTPException(404, "Share link not found")
    active = _is_active(share)
    user = await _db.users.find_one({"user_id": share["user_id"]}, {"_id": 0, "user_id": 1, "name": 1})
    return {
        "active": active,
        "name": share.get("name"),
        "owner_name": (user or {}).get("name") or "Smeagy user",
        "allow_download": share.get("allow_download", True),
        "expires_at": share.get("expires_at"),
        "revoked": share.get("revoked", False),
    }


async def _live_share(token: str) -> dict:
    share = await _db.shares.find_one({"token": token}, {"_id": 0})
    if not share or not _is_active(share):
        raise HTTPException(404, "Share link is no longer active")
    return share


@public_router.get("/{token}/pl")
async def share_pl(
    token: str,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
):
    share = await _live_share(token)
    await _record_view(share)
    q = {"user_id": share["user_id"]}
    if from_ or to:
        rng = {}
        if from_: rng["$gte"] = from_
        if to: rng["$lte"] = to
        q["date"] = rng
    rows = await _db.transactions.find(q, {"_id": 0}).to_list(length=100000)
    totals = {c: 0.0 for c in CATEGORIES}
    monthly: dict[str, dict] = {}
    for d in rows:
        amt = decrypt_float(d.get("amount_enc")) or 0.0
        cat = d.get("category", "uncategorized")
        absv = abs(amt)
        totals[cat if cat in totals else "uncategorized"] += absv
        ym = (d.get("date") or "")[:7]
        if ym:
            m = monthly.setdefault(ym, {c: 0.0 for c in CATEGORIES})
            m[cat if cat in totals else "uncategorized"] += absv
    EXPENSE = {"essentials", "lifestyle", "debt_service", "taxes", "business"}
    def _net(t):
        return t["income"] - sum(t.get(k, 0) for k in EXPENSE)
    net = _net(totals)
    return {
        "totals": totals,
        "net_income": net,
        "savings_rate": (net / totals["income"]) if totals["income"] > 0 else 0,
        "monthly": [{"month": k, **v, "net": _net(v)}
                    for k, v in sorted(monthly.items())],
        "transaction_count": len(rows),
    }


@public_router.get("/{token}/transactions")
async def share_transactions(
    token: str,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
    limit: int = Query(2000, le=10000),
):
    share = await _live_share(token)
    q = {"user_id": share["user_id"]}
    if from_ or to:
        rng = {}
        if from_: rng["$gte"] = from_
        if to: rng["$lte"] = to
        q["date"] = rng
    rows = await _db.transactions.find(q, {"_id": 0}).sort("date", -1).limit(limit).to_list(length=limit)
    items = []
    for d in rows:
        items.append({
            "id": d["id"],
            "date": d["date"],
            "description": decrypt_str(d.get("description_enc")) or "",
            "amount": decrypt_float(d.get("amount_enc")) or 0.0,
            "category": d.get("category", "uncategorized"),
            "comment": decrypt_str(d.get("comment_enc")),
            "has_receipt": bool(d.get("receipt_id")),
        })
    return {"items": items, "count": len(items)}


@public_router.get("/{token}/spending")
async def share_spending(
    token: str,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
):
    share = await _live_share(token)
    return await spending_module.build_spending(share["user_id"], from_, to)


@public_router.get("/{token}/export.csv")
async def share_export_csv(token: str):
    share = await _live_share(token)
    if not share.get("allow_download", True):
        raise HTTPException(403, "Downloads disabled by owner")
    rows = await _db.transactions.find(
        {"user_id": share["user_id"]}, {"_id": 0}
    ).sort("date", 1).to_list(length=100000)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Date", "Description", "Amount", "Category", "Comment"])
    for d in rows:
        w.writerow([
            d.get("date", ""),
            decrypt_str(d.get("description_enc")) or "",
            f"{decrypt_float(d.get('amount_enc')) or 0:.2f}",
            d.get("category", ""),
            decrypt_str(d.get("comment_enc")) or "",
        ])
    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="shared-transactions.csv"'},
    )


@public_router.get("/{token}/export.pdf")
async def share_export_pdf(token: str):
    share = await _live_share(token)
    if not share.get("allow_download", True):
        raise HTTPException(403, "Downloads disabled by owner")
    from exports import build_pl_pdf
    user = await _db.users.find_one({"user_id": share["user_id"]}, {"_id": 0})
    pdf_bytes = await build_pl_pdf(user, None, None)
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="shared-pl.pdf"'},
    )


@public_router.post("/{token}/extension")
async def request_extension(token: str, body: ExtensionRequestIn):
    """Accountant requests an extension. No auth required.
    Rate-limited to max 3 pending requests per share."""
    share = await _db.shares.find_one({"token": token}, {"_id": 0})
    if not share:
        raise HTTPException(404, "Share link not found")
    pending = await _db.share_extensions.count_documents(
        {"share_id": share["id"], "status": "pending"}
    )
    if pending >= 3:
        raise HTTPException(429, "Too many pending requests; ask the owner to review existing ones")
    ext_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    await _db.share_extensions.insert_one({
        "id": ext_id,
        "share_id": share["id"],
        "user_id": share["user_id"],
        "requested_days": body.requested_days,
        "justification": body.justification.strip(),
        "requester_name": (body.requester_name or "").strip() or None,
        "requester_email": (body.requester_email or "").strip().lower() or None,
        "status": "pending",
        "created_at": now.isoformat(),
        "reviewed_at": None,
    })
    # Notify owner via email (best-effort, never block)
    try:
        owner = await _db.users.find_one({"user_id": share["user_id"]}, {"_id": 0})
        if owner and owner.get("email"):
            from email_service import send_extension_request_notification
            await send_extension_request_notification(
                owner_email=owner["email"],
                owner_name=owner.get("name"),
                share_name=share.get("name", "shared dashboard"),
                requester_name=body.requester_name,
                requester_email=body.requester_email,
                requested_days=body.requested_days,
                justification=body.justification.strip(),
            )
    except Exception as e:
        logger.warning(f"Extension notification email failed: {e}")
    return {"ok": True, "id": ext_id, "status": "pending"}
