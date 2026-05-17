"""
Reports module: user-defined scheduled P&L email reports + APScheduler runner.
Pro-only. Daily worker at 06:00 UTC checks which schedules are due today
(day-of-month match, last sent != today's run).
"""
import os
import asyncio
import logging
import uuid
from datetime import datetime, timezone, timedelta
from calendar import monthrange
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from apscheduler.schedulers.asyncio import AsyncIOScheduler

import subscription as subscription_module

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/reports")
_db = None
_scheduler: Optional[AsyncIOScheduler] = None

PERIODS = ["last_month", "month_to_date", "year_to_date"]


def attach_db(db):
    global _db
    _db = db


class ScheduleIn(BaseModel):
    name: Optional[str] = None
    day_of_month: int = Field(1, ge=1, le=31)
    period: str = "last_month"
    recipients: List[EmailStr]
    cc: Optional[List[EmailStr]] = None
    note: Optional[str] = None
    enabled: bool = True


class ScheduleOut(BaseModel):
    id: str
    name: Optional[str] = None
    day_of_month: int
    period: str
    recipients: List[str]
    cc: List[str] = []
    note: Optional[str] = None
    enabled: bool
    last_run_at: Optional[str] = None
    last_status: Optional[str] = None
    created_at: str


async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


def _doc_to_out(d: dict) -> ScheduleOut:
    return ScheduleOut(
        id=d["id"],
        name=d.get("name"),
        day_of_month=d["day_of_month"],
        period=d["period"],
        recipients=d.get("recipients", []),
        cc=d.get("cc", []) or [],
        note=d.get("note"),
        enabled=d.get("enabled", True),
        last_run_at=d.get("last_run_at"),
        last_status=d.get("last_status"),
        created_at=d.get("created_at", ""),
    )


@router.get("", response_model=List[ScheduleOut])
async def list_schedules(request: Request):
    user = await _user(request)
    rows = await _db.report_schedules.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(length=200)
    return [_doc_to_out(r) for r in rows]


@router.post("", response_model=ScheduleOut)
async def create_schedule(body: ScheduleIn, request: Request):
    user = await _user(request)
    if body.period not in PERIODS:
        raise HTTPException(400, f"Period must be one of: {PERIODS}")
    if not body.recipients:
        raise HTTPException(400, "At least one recipient required")
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "name": body.name or f"Monthly P&L · day {body.day_of_month}",
        "day_of_month": body.day_of_month,
        "period": body.period,
        "recipients": [str(r) for r in body.recipients],
        "cc": [str(c) for c in (body.cc or [])],
        "note": body.note,
        "enabled": body.enabled,
        "last_run_at": None,
        "last_status": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await _db.report_schedules.insert_one(doc)
    return _doc_to_out(doc)


@router.patch("/{sched_id}", response_model=ScheduleOut)
async def update_schedule(sched_id: str, body: ScheduleIn, request: Request):
    user = await _user(request)
    if body.period not in PERIODS:
        raise HTTPException(400, "Invalid period")
    update = {
        "name": body.name,
        "day_of_month": body.day_of_month,
        "period": body.period,
        "recipients": [str(r) for r in body.recipients],
        "cc": [str(c) for c in (body.cc or [])],
        "note": body.note,
        "enabled": body.enabled,
    }
    res = await _db.report_schedules.update_one(
        {"id": sched_id, "user_id": user["user_id"]}, {"$set": update}
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Not found")
    doc = await _db.report_schedules.find_one({"id": sched_id}, {"_id": 0})
    return _doc_to_out(doc)


@router.delete("/{sched_id}")
async def delete_schedule(sched_id: str, request: Request):
    user = await _user(request)
    res = await _db.report_schedules.delete_one(
        {"id": sched_id, "user_id": user["user_id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@router.post("/{sched_id}/run")
async def run_now(sched_id: str, request: Request):
    """Trigger a one-off run of the schedule (for testing)."""
    user = await _user(request)
    doc = await _db.report_schedules.find_one(
        {"id": sched_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(404, "Not found")
    sent = await _send_schedule(doc)
    if not sent.get("ok"):
        err = sent.get("error", "unknown")
        if err == "not_pro":
            raise HTTPException(402, "Pro subscription required to send reports")
        raise HTTPException(502, f"Send failed: {err}")
    return sent


def _period_range(period: str, today: datetime) -> tuple[Optional[str], Optional[str]]:
    """Return (from_iso, to_iso) for given period name. today should be UTC date."""
    d = today.date()
    if period == "last_month":
        # First of this month, then back one day to get last month
        first_this = d.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        first_prev = last_prev.replace(day=1)
        return first_prev.isoformat(), last_prev.isoformat()
    if period == "month_to_date":
        return d.replace(day=1).isoformat(), d.isoformat()
    if period == "year_to_date":
        return d.replace(month=1, day=1).isoformat(), d.isoformat()
    return None, None


async def _send_schedule(doc: dict) -> dict:
    """Generate PDF and email it via the email service. Records log."""
    from exports import build_pl_pdf
    import email_service  # avoid circular

    user = await _db.users.find_one({"user_id": doc["user_id"]}, {"_id": 0})
    if not user:
        return {"ok": False, "error": "user_not_found"}

    # Pro check
    sub = await subscription_module.is_pro(doc["user_id"])
    if not sub["active"]:
        await _db.report_schedules.update_one(
            {"id": doc["id"]},
            {"$set": {"last_run_at": datetime.now(timezone.utc).isoformat(),
                      "last_status": "skipped_not_pro"}}
        )
        return {"ok": False, "error": "not_pro"}

    today = datetime.now(timezone.utc)
    from_, to_ = _period_range(doc["period"], today)
    try:
        pdf_bytes = await build_pl_pdf(user, from_, to_)
        result = await email_service.send_pdf_email(
            user=user,
            to=doc["recipients"],
            cc=doc.get("cc") or None,
            subject=f"Smeagy Ledger — {doc.get('name') or 'Scheduled P&L Report'}",
            note=doc.get("note"),
            pdf_bytes=pdf_bytes,
            from_iso=from_,
            to_iso=to_,
            kind="scheduled_pl",
        )
        await _db.report_schedules.update_one(
            {"id": doc["id"]},
            {"$set": {"last_run_at": today.isoformat(), "last_status": "sent"}}
        )
        return {"ok": True, "email_id": result.get("email_id")}
    except Exception as e:
        logger.error(f"Schedule {doc['id']} send failed: {e}")
        await _db.report_schedules.update_one(
            {"id": doc["id"]},
            {"$set": {"last_run_at": today.isoformat(), "last_status": f"error: {str(e)[:120]}"}}
        )
        return {"ok": False, "error": str(e)}


async def _daily_runner():
    """Run every day; find schedules whose day_of_month matches today, not yet run today."""
    today = datetime.now(timezone.utc)
    today_dom = today.day
    days_in_month = monthrange(today.year, today.month)[1]
    # If day_of_month exceeds month length (e.g., 31 in Feb), trigger on last day
    candidate_doms = {today_dom}
    if today_dom == days_in_month:
        candidate_doms.update(range(today_dom + 1, 32))
    today_iso_date = today.date().isoformat()

    cursor = _db.report_schedules.find({
        "enabled": True,
        "day_of_month": {"$in": list(candidate_doms)},
    }, {"_id": 0})
    schedules = await cursor.to_list(length=10000)
    for s in schedules:
        last = s.get("last_run_at")
        if last and last.startswith(today_iso_date):
            continue
        try:
            await _send_schedule(s)
        except Exception as e:
            logger.error(f"Scheduler iter failed for {s.get('id')}: {e}")


def start_scheduler():
    """Kick off APScheduler. Idempotent."""
    global _scheduler
    if _scheduler and _scheduler.running:
        return _scheduler
    _scheduler = AsyncIOScheduler(timezone="UTC")
    # Daily check at 06:00 UTC
    _scheduler.add_job(_daily_runner, "cron", hour=6, minute=0, id="daily_reports")
    # Daily budget alert scan at 08:00 UTC
    import budgets as budgets_module
    _scheduler.add_job(
        budgets_module.scan_and_alert_all_budgets,
        "cron", hour=8, minute=0, id="budget_alerts",
    )
    # Weekly insights digest — Monday 09:00 UTC
    import insights as insights_module
    _scheduler.add_job(
        insights_module.scheduled_weekly_digest,
        "cron", day_of_week="mon", hour=9, minute=0, id="weekly_digest",
    )
    # Monthly insights digest — 1st of month 09:30 UTC
    _scheduler.add_job(
        insights_module.scheduled_monthly_digest,
        "cron", day=1, hour=9, minute=30, id="monthly_digest",
    )
    _scheduler.start()
    logger.info("Reports scheduler started (daily 06:00 UTC + budget alerts 08:00 UTC + weekly/monthly digest).")
    return _scheduler
