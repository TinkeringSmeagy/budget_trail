"""
Stripe subscription module ($9/mo Pro plan - unlocks Tax-Ready Export).
Routes mounted at /api/subscription/* and /api/webhook/stripe.

Security: amount is fixed server-side. Frontend only provides origin URL.
"""
import os
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import APIRouter, HTTPException, Request, Depends
from pydantic import BaseModel
from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout, CheckoutSessionRequest,
)

logger = logging.getLogger(__name__)

# Fixed server-side package definitions (NEVER accept amount from frontend)
PLANS = {
    "monthly":   {"price": 9.00,  "days": 30,  "label": "Monthly"},
    "six_month": {"price": 45.00, "days": 180, "label": "6 months"},
    "annual":    {"price": 90.00, "days": 365, "label": "Annual"},
}
PRO_PRICE_USD = 9.00
PRO_DURATION_DAYS = 30  # legacy reference

router = APIRouter(prefix="/api")
_db = None


def attach_db(db):
    global _db
    _db = db


class CheckoutIn(BaseModel):
    origin_url: str  # frontend's window.location.origin
    plan_id: Optional[str] = "monthly"  # monthly | six_month | annual


def _make_checkout(host_url: str) -> StripeCheckout:
    api_key = os.environ.get("STRIPE_API_KEY")
    if not api_key:
        raise HTTPException(500, "Stripe not configured")
    webhook_url = f"{host_url.rstrip('/')}/api/webhook/stripe"
    return StripeCheckout(api_key=api_key, webhook_url=webhook_url)


async def is_pro(user_id: str) -> dict:
    """Return {active: bool, expires_at: iso|null}."""
    sub = await _db.subscriptions.find_one({"user_id": user_id}, {"_id": 0})
    if not sub:
        return {"active": False, "expires_at": None}
    exp = sub.get("expires_at")
    if isinstance(exp, str):
        exp_dt = datetime.fromisoformat(exp)
    else:
        exp_dt = exp
    if exp_dt.tzinfo is None:
        exp_dt = exp_dt.replace(tzinfo=timezone.utc)
    active = exp_dt > datetime.now(timezone.utc)
    return {"active": active, "expires_at": exp_dt.isoformat()}


@router.get("/subscription/plans")
async def list_plans():
    """Public plan catalog for the UI to render. Uses exact 12/6-month math
    (annual = 12 monthly payments equivalent, six_month = 6) to avoid
    overstating savings."""
    monthly_price = PLANS["monthly"]["price"]
    EXACT_MONTHS = {"monthly": 1, "six_month": 6, "annual": 12}
    out = []
    for pid, p in PLANS.items():
        months = EXACT_MONTHS.get(pid, p["days"] / 30.0)
        monthly_equiv = p["price"] / months
        if pid == "monthly":
            savings_pct = 0
        else:
            full_price_if_monthly = monthly_price * months
            savings_pct = round((1 - p["price"] / full_price_if_monthly) * 100)
        out.append({
            "id": pid,
            "label": p["label"],
            "price": p["price"],
            "days": p["days"],
            "months": months,
            "monthly_equivalent": round(monthly_equiv, 2),
            "savings_pct": savings_pct,
        })
    return {"plans": out}


@router.post("/subscription/checkout")
async def create_checkout(body: CheckoutIn, request: Request):
    # Auth
    from auth import current_user
    user = await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )

    host_url = str(request.base_url)
    stripe_checkout = _make_checkout(host_url)

    plan_id = body.plan_id or "monthly"
    if plan_id not in PLANS:
        raise HTTPException(400, "Invalid plan")
    plan = PLANS[plan_id]

    origin = body.origin_url.rstrip("/")
    success_url = f"{origin}/billing?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}/billing?cancelled=1"
    metadata = {
        "user_id": user["user_id"],
        "email": user["email"],
        "plan": plan_id,
        "duration_days": str(plan["days"]),
        "source": "smeagy_web",
    }

    req = CheckoutSessionRequest(
        amount=plan["price"],
        currency="usd",
        success_url=success_url,
        cancel_url=cancel_url,
        metadata=metadata,
    )
    session = await stripe_checkout.create_checkout_session(req)

    # Record pending payment
    await _db.payment_transactions.insert_one({
        "session_id": session.session_id,
        "user_id": user["user_id"],
        "email": user["email"],
        "amount": plan["price"],
        "currency": "usd",
        "plan": plan_id,
        "duration_days": plan["days"],
        "metadata": metadata,
        "payment_status": "initiated",
        "status": "pending",
        "credited": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    return {"url": session.url, "session_id": session.session_id, "plan": plan_id}


@router.get("/subscription/checkout/status/{session_id}")
async def checkout_status(session_id: str, request: Request):
    from auth import current_user
    user = await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )
    txn = await _db.payment_transactions.find_one(
        {"session_id": session_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not txn:
        raise HTTPException(404, "Payment session not found")

    host_url = str(request.base_url)
    stripe_checkout = _make_checkout(host_url)
    try:
        status = await stripe_checkout.get_checkout_status(session_id)
    except Exception as e:
        # emergentintegrations may fail (e.g., shared sk_test_emergent cannot
        # retrieve its own sessions). Fall back to DB state so polling can
        # continue gracefully; webhook will credit once Stripe delivers it.
        logger.warning(f"get_checkout_status failed for {session_id}: {e}")
        # If subscription already credited by webhook, surface 'paid'.
        sub = await _db.subscriptions.find_one({"user_id": user["user_id"]}, {"_id": 0})
        active = False
        if sub:
            exp = sub.get("expires_at")
            exp_dt = datetime.fromisoformat(exp) if isinstance(exp, str) else exp
            if exp_dt and exp_dt.tzinfo is None:
                exp_dt = exp_dt.replace(tzinfo=timezone.utc)
            active = bool(exp_dt and exp_dt > datetime.now(timezone.utc))
        if txn.get("credited") or active:
            return {
                "session_id": session_id,
                "payment_status": "paid",
                "status": "complete",
                "amount_total": int(PRO_PRICE_USD * 100),
                "currency": "usd",
            }
        return {
            "session_id": session_id,
            "payment_status": "pending",
            "status": "open",
            "amount_total": int(PRO_PRICE_USD * 100),
            "currency": "usd",
            "note": "Status check temporarily unavailable; will reconcile via webhook.",
        }

    # Update record
    await _db.payment_transactions.update_one(
        {"session_id": session_id},
        {"$set": {
            "payment_status": status.payment_status,
            "status": status.status,
            "amount_total": status.amount_total,
            "currency_actual": status.currency,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )

    # Credit subscription only once
    if status.payment_status == "paid" and not txn.get("credited"):
        days = int(txn.get("duration_days") or PRO_DURATION_DAYS)
        plan_id = txn.get("plan") or "monthly"
        await _grant_pro(user["user_id"], days=days, plan_id=plan_id)
        await _db.payment_transactions.update_one(
            {"session_id": session_id}, {"$set": {"credited": True}}
        )

    return {
        "session_id": session_id,
        "payment_status": status.payment_status,
        "status": status.status,
        "amount_total": status.amount_total,
        "currency": status.currency,
    }


@router.get("/subscription/status")
async def subscription_status(request: Request):
    from auth import current_user
    user = await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )
    return await is_pro(user["user_id"])


@router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    signature = request.headers.get("Stripe-Signature", "")
    host_url = str(request.base_url)
    stripe_checkout = _make_checkout(host_url)
    try:
        evt = await stripe_checkout.handle_webhook(body, signature)
    except Exception as e:
        logger.error(f"Webhook handling failed: {e}")
        # Return 200 to avoid Stripe retries on signature/parse errors when
        # using the shared test key. Real signing secrets in prod will work.
        return {"ok": False, "error": "invalid_webhook"}

    if evt.event_type in ("checkout.session.completed",) and evt.payment_status == "paid":
        session_id = evt.session_id
        txn = await _db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        if txn and not txn.get("credited"):
            days = int(txn.get("duration_days") or PRO_DURATION_DAYS)
            plan_id = txn.get("plan") or "monthly"
            await _grant_pro(txn["user_id"], days=days, plan_id=plan_id)
            await _db.payment_transactions.update_one(
                {"session_id": session_id},
                {"$set": {"credited": True, "payment_status": "paid", "status": "complete"}},
            )
    return {"ok": True}


async def _grant_pro(user_id: str, days: int = PRO_DURATION_DAYS, plan_id: str = "monthly"):
    """Extend or create Pro subscription by `days`."""
    existing = await _db.subscriptions.find_one({"user_id": user_id}, {"_id": 0})
    now = datetime.now(timezone.utc)
    base = now
    if existing:
        cur = existing.get("expires_at")
        cur_dt = datetime.fromisoformat(cur) if isinstance(cur, str) else cur
        if cur_dt and cur_dt.tzinfo is None:
            cur_dt = cur_dt.replace(tzinfo=timezone.utc)
        if cur_dt and cur_dt > now:
            base = cur_dt
    new_exp = base + timedelta(days=days)
    await _db.subscriptions.update_one(
        {"user_id": user_id},
        {"$set": {
            "user_id": user_id,
            "plan": plan_id,
            "expires_at": new_exp.isoformat(),
            "updated_at": now.isoformat(),
        }, "$setOnInsert": {"created_at": now.isoformat()}},
        upsert=True,
    )
