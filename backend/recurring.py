"""
Recurring transaction detection.

Heuristic:
- Group transactions by normalised description.
- A group is "recurring" if:
  - it has >= 3 occurrences spanning >= 60 days
  - mean inter-arrival is between 25-35 (monthly), 13-15 (biweekly), 6-8 (weekly), or 85-95 (quarterly), 350-380 (yearly)
  - amounts are within 15% of the median amount (or median amount is identical for fixed bills)

Result: list of {description_sample, cadence, est_next, avg_amount, label, last_seen, occurrences}
Read-only — does not mutate the DB.
"""
import statistics
from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, Request

from encryption import decrypt_str, decrypt_float

router = APIRouter(prefix="/api/recurring")
_db = None


def attach_db(db):
    global _db
    _db = db


async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


# (cadence_name, min_days, max_days, target_days)
_CADENCES = [
    ("weekly", 6, 8, 7),
    ("biweekly", 13, 15, 14),
    ("monthly", 25, 35, 30),
    ("quarterly", 85, 95, 90),
    ("yearly", 350, 380, 365),
]


def _classify_cadence(intervals_days: list[float]) -> tuple[str, float] | None:
    if not intervals_days:
        return None
    mean = statistics.mean(intervals_days)
    # Stddev check for stability
    sd = statistics.pstdev(intervals_days) if len(intervals_days) > 1 else 0.0
    for name, lo, hi, target in _CADENCES:
        if lo <= mean <= hi and sd <= max(target * 0.25, 3.0):
            return (name, mean)
    return None


@router.get("")
async def list_recurring(request: Request):
    user = await _user(request)
    rows = await _db.transactions.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("date", 1).to_list(length=50000)

    # Group by normalised description (fallback to decrypting on the fly when desc_norm absent)
    groups: dict[str, list[dict]] = {}
    for d in rows:
        amt = decrypt_float(d.get("amount_enc")) or 0.0
        # Skip income (positive amounts) — focus on outgoing recurring charges.
        # Allow if user labelled as fixed_cost regardless of sign.
        if amt > 0 and d.get("category") != "fixed_cost":
            continue
        key = (d.get("desc_norm") or "").strip()
        if not key:
            raw = decrypt_str(d.get("description_enc")) or ""
            key = raw.strip().lower()
            if not key:
                continue
        groups.setdefault(key, []).append({
            "id": d["id"],
            "date": d["date"],
            "amount": amt,
            "label": d.get("label"),
            "category": d.get("category"),
            "description": decrypt_str(d.get("description_enc")) or "",
        })

    out = []
    for key, items in groups.items():
        if len(items) < 3:
            continue
        dates = [datetime.fromisoformat(it["date"]) for it in items]
        span_days = (dates[-1] - dates[0]).days
        if span_days < 60:
            continue
        intervals = [(dates[i + 1] - dates[i]).days for i in range(len(dates) - 1) if (dates[i + 1] - dates[i]).days > 0]
        if not intervals:
            continue
        cad = _classify_cadence(intervals)
        if not cad:
            continue
        cadence_name, mean_interval = cad

        amounts = [abs(it["amount"]) for it in items]
        med = statistics.median(amounts)
        if med == 0:
            continue
        # Amount stability check — 80% of charges within 25% of median
        in_band = sum(1 for a in amounts if abs(a - med) / med <= 0.25)
        if in_band / len(amounts) < 0.8:
            continue

        last = items[-1]
        est_next = (dates[-1] + timedelta(days=round(mean_interval))).date().isoformat()
        # Pick the most-common non-null label
        labels = [it["label"] for it in items if it.get("label")]
        common_label = max(set(labels), key=labels.count) if labels else None

        out.append({
            "key": key,
            "description_sample": last["description"],
            "cadence": cadence_name,
            "mean_interval_days": round(mean_interval, 1),
            "occurrences": len(items),
            "first_seen": items[0]["date"],
            "last_seen": items[-1]["date"],
            "est_next": est_next,
            "avg_amount": round(statistics.mean(amounts), 2),
            "median_amount": round(med, 2),
            "label": common_label,
            "bucket": last["category"],
            "monthly_equivalent": round(med * (30.0 / mean_interval), 2),
        })

    # Sort by monthly cost descending
    out.sort(key=lambda x: x["monthly_equivalent"], reverse=True)
    total_monthly = round(sum(r["monthly_equivalent"] for r in out), 2)
    return {
        "items": out,
        "count": len(out),
        "total_monthly_equivalent": total_monthly,
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
