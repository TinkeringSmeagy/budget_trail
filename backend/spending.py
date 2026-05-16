"""
Spending analysis: by merchant, by category, by month.
Used both by user-authenticated endpoint and the public share-link endpoint.
"""
import re
from typing import Optional
from datetime import datetime, timezone

from fastapi import APIRouter, Request, Query

from encryption import decrypt_str, decrypt_float
from categorize import CATEGORIES

router = APIRouter(prefix="/api/spending")
_db = None


def attach_db(db):
    global _db
    _db = db


def _date_query(from_: Optional[str], to: Optional[str]) -> dict:
    if not from_ and not to:
        return {}
    f = {}
    if from_:
        f["$gte"] = from_
    if to:
        f["$lte"] = to
    return {"date": f}


# Normalize merchant from description: collapse trailing junk like card numbers, dates.
_MERCHANT_CLEAN_RE = re.compile(
    r"\b(card|x{2,}|crd|ref|auth|debit|credit|pos|pin|purchase|payment)\b.*",
    re.IGNORECASE,
)
# Strip card-suffix-style numbers (4+ digits) at end. Preserve short brand
# suffixes like "7-11", "76", "5 Guys", store numbers ≤ 3 digits.
_TRAILING_LONG_NUM_RE = re.compile(r"\s+\d{4,}\s*$")
# Strip ALL-CAPS multi-word location names at end (e.g., "NEWARK OH").
_TRAILING_CITY_STATE_RE = re.compile(r"\s+[A-Z]{2,}(\s+[A-Z]{2,})+\s*$")
_TRAILING_DATES_RE = re.compile(r"\s+\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?\s*$")


def _normalize_merchant(desc: str) -> str:
    s = desc.strip()
    s = _MERCHANT_CLEAN_RE.sub("", s)
    s = _TRAILING_DATES_RE.sub("", s)
    s = _TRAILING_LONG_NUM_RE.sub("", s)
    s = _TRAILING_CITY_STATE_RE.sub("", s)
    s = s.strip(" -·,/")
    # Title-case if mostly upper-case
    if s and s.upper() == s and len(s) > 4:
        s = s.title()
    return s or desc.strip()[:40]


async def build_spending(user_id: str, from_: Optional[str], to: Optional[str]) -> dict:
    q = {"user_id": user_id, **_date_query(from_, to)}
    rows = await _db.transactions.find(q, {"_id": 0}).to_list(length=100000)

    # By merchant: total spent (expense only - negative amounts)
    merchants: dict[str, dict] = {}
    cat_totals: dict[str, float] = {c: 0.0 for c in CATEGORIES}
    by_month: dict[str, dict] = {}
    total_in = 0.0
    total_out = 0.0

    for d in rows:
        desc = decrypt_str(d.get("description_enc")) or ""
        amt = decrypt_float(d.get("amount_enc")) or 0.0
        cat = d.get("category", "uncategorized")
        date = d.get("date", "")
        ym = date[:7]

        absv = abs(amt)
        if amt < 0:
            total_out += absv
            merchant = _normalize_merchant(desc)
            m = merchants.setdefault(merchant, {"merchant": merchant, "total": 0.0, "count": 0, "category": cat})
            m["total"] += absv
            m["count"] += 1
        else:
            total_in += absv

        if cat in cat_totals:
            cat_totals[cat] += absv

        if ym:
            mb = by_month.setdefault(ym, {"month": ym, "income": 0.0, "spending": 0.0, "net": 0.0})
            if amt >= 0:
                mb["income"] += absv
            else:
                mb["spending"] += absv
            mb["net"] = mb["income"] - mb["spending"]

    top_merchants = sorted(merchants.values(), key=lambda m: -m["total"])[:15]
    monthly = sorted(by_month.values(), key=lambda x: x["month"])

    return {
        "top_merchants": top_merchants,
        "category_totals": cat_totals,
        "monthly": monthly,
        "totals": {"income": total_in, "spending": total_out, "net": total_in - total_out},
        "transaction_count": len(rows),
        "period": {"from": from_, "to": to},
    }


@router.get("")
async def spending(
    request: Request,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
):
    from auth import current_user
    user = await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )
    return await build_spending(user["user_id"], from_, to)
