"""
Budgets per label or bucket. Monthly period (calendar-month) for now.

Collection: budgets - {id, user_id, scope_type (label|bucket), scope_value, amount, alert_threshold, created_at}
Uniqueness per (user_id, scope_type, scope_value).
"""
import logging
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from encryption import decrypt_float

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/budgets")
_db = None


def attach_db(db):
    global _db
    _db = db


BUCKETS = ["income", "essentials", "lifestyle", "debt_service",
           "savings_investments", "taxes", "business", "transfers", "uncategorized"]


class BudgetIn(BaseModel):
    scope_type: str  # "label" or "bucket"
    scope_value: str
    amount: float = Field(..., gt=0)
    alert_threshold: float = Field(0.8, ge=0.1, le=1.5)


class BudgetUpdate(BaseModel):
    amount: Optional[float] = Field(None, gt=0)
    alert_threshold: Optional[float] = Field(None, ge=0.1, le=1.5)


class BudgetOut(BaseModel):
    id: str
    scope_type: str
    scope_value: str
    amount: float
    alert_threshold: float
    spent: float
    progress: float          # spent / amount
    remaining: float
    over_budget: bool
    near_limit: bool
    period_label: str
    txn_count: int


async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


def _current_month_range() -> tuple[str, str]:
    """Return (start_iso, end_iso) for the current calendar month (inclusive start, inclusive end)."""
    now = datetime.now(timezone.utc)
    start = now.replace(day=1)
    if now.month == 12:
        end_year, end_month = now.year + 1, 1
    else:
        end_year, end_month = now.year, now.month + 1
    end = now.replace(year=end_year, month=end_month, day=1)
    return (start.date().isoformat(), end.date().isoformat())  # end is first of next month (exclusive)


async def _compute_spent(user_id: str, scope_type: str, scope_value: str) -> tuple[float, int]:
    """Sum absolute amounts of transactions matching scope in the current month."""
    start, end = _current_month_range()
    q = {
        "user_id": user_id,
        "date": {"$gte": start, "$lt": end},
    }
    if scope_type == "label":
        q["label"] = scope_value
    elif scope_type == "bucket":
        q["category"] = scope_value
    else:
        return (0.0, 0)
    rows = await _db.transactions.find(q, {"_id": 0, "amount_enc": 1}).to_list(length=20000)
    total = 0.0
    for d in rows:
        amt = decrypt_float(d.get("amount_enc")) or 0.0
        # Budgets track expenses, so use absolute value of negative amounts.
        # For revenue scope, also use absolute (treating as "target").
        total += abs(amt)
    return (total, len(rows))


async def _enrich(b: dict) -> dict:
    spent, count = await _compute_spent(b["user_id"], b["scope_type"], b["scope_value"])
    amount = float(b["amount"])
    progress = spent / amount if amount > 0 else 0.0
    threshold = float(b.get("alert_threshold", 0.8))
    start, end = _current_month_range()
    return {
        "id": b["id"],
        "scope_type": b["scope_type"],
        "scope_value": b["scope_value"],
        "amount": amount,
        "alert_threshold": threshold,
        "spent": round(spent, 2),
        "progress": round(progress, 4),
        "remaining": round(amount - spent, 2),
        "over_budget": progress >= 1.0,
        "near_limit": threshold <= progress < 1.0,
        "period_label": start[:7],  # YYYY-MM
        "txn_count": count,
    }


async def _validate_scope(user_id: str, scope_type: str, scope_value: str):
    if scope_type == "bucket":
        if scope_value not in BUCKETS:
            raise HTTPException(400, f"Invalid bucket scope: {scope_value}")
        return
    if scope_type == "label":
        lbl = await _db.user_labels.find_one(
            {"user_id": user_id, "name": scope_value}, {"_id": 0, "id": 1}
        )
        if not lbl:
            raise HTTPException(400, f"Unknown label: {scope_value}")
        return
    raise HTTPException(400, "scope_type must be 'label' or 'bucket'")


@router.get("", response_model=List[BudgetOut])
async def list_budgets(request: Request):
    user = await _user(request)
    rows = await _db.budgets.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", 1).to_list(length=200)
    return [await _enrich(r) for r in rows]


@router.post("", response_model=BudgetOut)
async def create_budget(body: BudgetIn, request: Request):
    user = await _user(request)
    await _validate_scope(user["user_id"], body.scope_type, body.scope_value)
    existing = await _db.budgets.find_one(
        {"user_id": user["user_id"], "scope_type": body.scope_type, "scope_value": body.scope_value},
        {"_id": 0, "id": 1},
    )
    if existing:
        raise HTTPException(409, f"A budget for {body.scope_type} '{body.scope_value}' already exists")
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "scope_type": body.scope_type,
        "scope_value": body.scope_value,
        "amount": float(body.amount),
        "alert_threshold": float(body.alert_threshold),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await _db.budgets.insert_one(doc)
    return await _enrich(doc)


@router.patch("/{budget_id}", response_model=BudgetOut)
async def update_budget(budget_id: str, body: BudgetUpdate, request: Request):
    user = await _user(request)
    b = await _db.budgets.find_one(
        {"id": budget_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not b:
        raise HTTPException(404, "Budget not found")
    upd = {}
    if body.amount is not None:
        upd["amount"] = float(body.amount)
    if body.alert_threshold is not None:
        upd["alert_threshold"] = float(body.alert_threshold)
    if upd:
        await _db.budgets.update_one({"id": budget_id}, {"$set": upd})
        b.update(upd)
    return await _enrich(b)


@router.delete("/{budget_id}")
async def delete_budget(budget_id: str, request: Request):
    user = await _user(request)
    res = await _db.budgets.delete_one({"id": budget_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Budget not found")
    return {"ok": True}


# ============================================================
# Scheduled scan: emit alert emails when budgets cross thresholds.
# Idempotent — uses budget.alerts_sent.{period_label} so each (budget, period,
# state) is alerted at most once.
# ============================================================
async def scan_and_alert_all_budgets():
    """Scheduler entrypoint. Walks all budgets, computes state, sends emails."""
    from email_service import send_budget_alert
    rows = await _db.budgets.find({}, {"_id": 0}).to_list(length=10000)
    sent = 0
    for b in rows:
        try:
            enriched = await _enrich(b)
        except Exception:
            continue
        progress = enriched["progress"]
        threshold = enriched["alert_threshold"]
        # Only alert if at or above threshold (over or near limit)
        if progress < threshold and not enriched["over_budget"]:
            continue
        state = "over" if enriched["over_budget"] else "near"
        period = enriched["period_label"]
        sent_map = b.get("alerts_sent") or {}
        key = f"{period}:{state}"
        if sent_map.get(key):
            continue  # already alerted for this period+state
        # Look up user
        user_doc = await _db.users.find_one(
            {"user_id": b["user_id"]},
            {"_id": 0, "email": 1, "name": 1, "preferences": 1},
        )
        if not user_doc:
            continue
        prefs = user_doc.get("preferences") or {}
        if prefs.get("budget_alert_emails") is False:
            continue
        await send_budget_alert(
            user_email=user_doc["email"],
            user_name=user_doc.get("name"),
            scope_label=b["scope_value"],
            scope_type=b["scope_type"],
            amount=enriched["amount"],
            spent=enriched["spent"],
            progress=enriched["progress"],
            period_label=enriched["period_label"],
            over_budget=enriched["over_budget"],
            user_id=b["user_id"],
        )
        sent_map[key] = datetime.now(timezone.utc).isoformat()
        await _db.budgets.update_one(
            {"id": b["id"]},
            {"$set": {"alerts_sent": sent_map}},
        )
        sent += 1
    logger.info(f"Budget alert scan: {sent} emails sent across {len(rows)} budgets")
    return {"sent": sent, "checked": len(rows)}


@router.post("/scan-alerts")
async def trigger_scan(request: Request):
    """Manual trigger for budget alert scan (also runs on schedule)."""
    user = await _user(request)
    # only allow user to scan their own — restrict the function to their budgets
    rows = await _db.budgets.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(length=200)
    from email_service import send_budget_alert
    sent = 0
    for b in rows:
        try:
            enriched = await _enrich(b)
        except Exception:
            continue
        if enriched["progress"] < enriched["alert_threshold"] and not enriched["over_budget"]:
            continue
        state = "over" if enriched["over_budget"] else "near"
        period = enriched["period_label"]
        sent_map = b.get("alerts_sent") or {}
        key = f"{period}:{state}"
        if sent_map.get(key):
            continue
        u = await _db.users.find_one(
            {"user_id": user["user_id"]},
            {"_id": 0, "email": 1, "name": 1, "preferences": 1},
        )
        if not u:
            continue
        prefs = u.get("preferences") or {}
        if prefs.get("budget_alert_emails") is False:
            continue
        await send_budget_alert(
            user_email=u["email"],
            user_name=u.get("name"),
            scope_label=b["scope_value"],
            scope_type=b["scope_type"],
            amount=enriched["amount"],
            spent=enriched["spent"],
            progress=enriched["progress"],
            period_label=enriched["period_label"],
            over_budget=enriched["over_budget"],
            user_id=user["user_id"],
        )
        sent_map[key] = datetime.now(timezone.utc).isoformat()
        await _db.budgets.update_one(
            {"id": b["id"]},
            {"$set": {"alerts_sent": sent_map}},
        )
        sent += 1
    return {"sent": sent, "checked": len(rows)}
