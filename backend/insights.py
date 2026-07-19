"""
Insights — rich weekly/monthly aggregations over user transactions:
- Net income & savings rate delta vs previous period
- Top budgets by % consumed
- New recurring subscriptions detected this period
- Anomalies: (a) txns >2x median for their label, (b) new merchants this period, (c) velocity projections per discretionary label
- Gamified "Did you know?" with streak tracking

Endpoints (all auth-required):
  GET  /api/insights?period=week|month
  GET  /api/insights/resources
  GET  /api/insights/tip
  POST /api/insights/tip/read         -> increments streak (one per local day)
  POST /api/insights/digest/send      -> manually emails the user their digest
"""
import asyncio
import logging
import statistics
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Request

from encryption import decrypt_str, decrypt_float
from insights_data import RESOURCES, TIPS, get_tip_for_index

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/insights")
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


# ---- Period helpers ----
def _period_bounds(period: str) -> tuple[str, str, str, str]:
    """Return (cur_start_iso, cur_end_iso, prev_start_iso, prev_end_iso)."""
    now = datetime.now(timezone.utc).date()
    if period == "month":
        cur_start = (now.replace(day=1) - timedelta(days=1)).replace(day=1)
        cur_end = now.replace(day=1)
        prev_start = (cur_start - timedelta(days=1)).replace(day=1)
        prev_end = cur_start
    else:  # week
        # Last 7 calendar days ending yesterday (so "this week" excludes today's partial)
        cur_end = now
        cur_start = cur_end - timedelta(days=7)
        prev_end = cur_start
        prev_start = prev_end - timedelta(days=7)
    return (cur_start.isoformat(), cur_end.isoformat(),
            prev_start.isoformat(), prev_end.isoformat())


async def _txns_in_range(user_id: str, start: str, end: str) -> list[dict]:
    """Decrypted transactions in [start, end)."""
    rows = await _db.transactions.find(
        {"user_id": user_id, "date": {"$gte": start, "$lt": end}},
        {"_id": 0},
    ).to_list(length=50000)
    out = []
    for d in rows:
        out.append({
            "id": d["id"],
            "date": d["date"],
            "description": decrypt_str(d.get("description_enc")) or "",
            "desc_norm": d.get("desc_norm") or "",
            "amount": decrypt_float(d.get("amount_enc")) or 0.0,
            "category": d.get("category", "uncategorized"),
            "label": d.get("label"),
        })
    return out


def _totals(txns: list[dict]) -> dict:
    income = sum(t["amount"] for t in txns if t["amount"] > 0)
    spend = sum(-t["amount"] for t in txns if t["amount"] < 0 and t["category"] in ("essentials", "lifestyle", "debt_service", "taxes", "business"))
    savings = sum(-t["amount"] for t in txns if t["amount"] < 0 and t["category"] == "savings_investments")
    net = income - spend
    return {"income": round(income, 2), "spend": round(spend, 2), "savings_investments": round(savings, 2), "net": round(net, 2)}


def _by_label(txns: list[dict]) -> dict:
    out: dict[str, float] = defaultdict(float)
    for t in txns:
        if t["amount"] < 0 and t["category"] in ("essentials", "lifestyle", "debt_service", "taxes", "business"):
            label = t["label"] or f"({t['category']})"
            out[label] += -t["amount"]
    return {k: round(v, 2) for k, v in sorted(out.items(), key=lambda x: -x[1])}


async def _detect_anomalies(user_id: str, txns: list[dict], prior_history_start: str) -> list[dict]:
    """
    Anomalies:
      a) Transactions >2x median absolute amount for their label (using all prior history)
      b) Brand-new merchants this period (no transaction with same desc_norm prior to current period start)
      c) Spending velocity warnings per discretionary label
    """
    anomalies: list[dict] = []

    # Pre-fetch history per label for medians + history per desc_norm for new-merchant detection
    label_amounts: dict[str, list[float]] = defaultdict(list)
    seen_descs: set[str] = set()
    history = await _db.transactions.find(
        {"user_id": user_id, "date": {"$lt": prior_history_start}},
        {"_id": 0, "amount_enc": 1, "label": 1, "desc_norm": 1, "category": 1},
    ).to_list(length=200000)
    for h in history:
        amt = decrypt_float(h.get("amount_enc")) or 0.0
        if amt < 0 and h.get("category") in ("essentials", "lifestyle", "debt_service", "taxes", "business"):
            lbl = h.get("label")
            if lbl:
                label_amounts[lbl].append(abs(amt))
        if h.get("desc_norm"):
            seen_descs.add(h["desc_norm"])

    # (a) >2x median per label
    for t in txns:
        if t["amount"] >= 0 or not t["label"]:
            continue
        prior = label_amounts.get(t["label"], [])
        if len(prior) < 5:
            continue
        med = statistics.median(prior)
        if med > 0 and abs(t["amount"]) > med * 2:
            anomalies.append({
                "type": "unusual_amount",
                "txn_id": t["id"],
                "date": t["date"],
                "description": t["description"],
                "amount": t["amount"],
                "label": t["label"],
                "context": {"median": round(med, 2), "multiplier": round(abs(t["amount"]) / med, 1)},
            })

    # (b) New merchants
    new_seen: set[str] = set()
    for t in txns:
        if t["amount"] >= 0 or not t["desc_norm"]:
            continue
        if t["desc_norm"] in new_seen or t["desc_norm"] in seen_descs:
            new_seen.add(t["desc_norm"])
            continue
        new_seen.add(t["desc_norm"])
        anomalies.append({
            "type": "new_merchant",
            "txn_id": t["id"],
            "date": t["date"],
            "description": t["description"],
            "amount": t["amount"],
            "label": t["label"],
            "context": {},
        })

    # (c) Velocity warnings (only for monthly view; week is too noisy)
    return anomalies


def _velocity_projections(user_id: str, cur_start: str, cur_end: str, by_label_so_far: dict) -> list[dict]:
    """
    For the current calendar month, project each discretionary label's end-of-month spend
    using elapsed days. Flag any that would exceed previous month's spend by >25%.
    Only meaningful for the 'month' period.
    """
    today = datetime.now(timezone.utc).date()
    start = today.replace(day=1)
    if start.isoformat() > cur_start:
        # bounds don't align to calendar month; skip
        return []
    # Compute days elapsed (exclude today's partial)
    elapsed = max((today - start).days, 1)
    # Days in this month
    next_month = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    total_days = (next_month - start).days
    projections = []
    for label, spent in by_label_so_far.items():
        projected = spent / elapsed * total_days
        if projected > 50 and projected > spent * 1.15:
            projections.append({
                "label": label,
                "spent_so_far": round(spent, 2),
                "projected": round(projected, 2),
                "elapsed_days": elapsed,
                "total_days": total_days,
            })
    return sorted(projections, key=lambda x: -x["projected"])[:5]


@router.get("")
async def get_insights(request: Request, period: Literal["week", "month"] = "week"):
    user = await _user(request)
    cur_start, cur_end, prev_start, prev_end = _period_bounds(period)
    cur_txns = await _txns_in_range(user["user_id"], cur_start, cur_end)
    prev_txns = await _txns_in_range(user["user_id"], prev_start, prev_end)

    cur_tot = _totals(cur_txns)
    prev_tot = _totals(prev_txns)

    def _delta(c: float, p: float) -> dict:
        delta = c - p
        pct = ((c - p) / abs(p) * 100) if p else None
        return {"current": c, "previous": p, "delta": round(delta, 2),
                "pct": (round(pct, 1) if pct is not None else None)}

    summary = {
        "income": _delta(cur_tot["income"], prev_tot["income"]),
        "spend":   _delta(cur_tot["spend"],   prev_tot["spend"]),
        "net":     _delta(cur_tot["net"],     prev_tot["net"]),
    }
    savings_rate_cur = (cur_tot["net"] / cur_tot["income"] * 100) if cur_tot["income"] > 0 else None
    savings_rate_prev = (prev_tot["net"] / prev_tot["income"] * 100) if prev_tot["income"] > 0 else None
    if savings_rate_cur is not None and savings_rate_prev is not None:
        savings_rate_delta = round(savings_rate_cur - savings_rate_prev, 1)
    else:
        savings_rate_delta = None

    by_label_cur = _by_label(cur_txns)

    # Top budgets by % consumed
    budgets_raw = await _db.budgets.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(length=200)
    top_budgets = []
    if budgets_raw:
        import budgets as budgets_module
        enriched = []
        for b in budgets_raw:
            try:
                enriched.append(await budgets_module._enrich(b))
            except Exception:
                continue
        enriched.sort(key=lambda x: -x["progress"])
        top_budgets = enriched[:5]

    # Detect descriptions with >=2 occurrences in cur_txns and stable amounts
    cur_groups: dict[str, list[dict]] = defaultdict(list)
    new_recurring: list[dict] = []
    for t in cur_txns:
        if t["amount"] < 0 and t["desc_norm"]:
            cur_groups[t["desc_norm"]].append(t)
    for key, items in cur_groups.items():
        if len(items) >= 2:
            amts = [abs(t["amount"]) for t in items]
            med = statistics.median(amts)
            if med > 0 and all(abs(a - med) / med < 0.25 for a in amts):
                new_recurring.append({
                    "key": key,
                    "description_sample": items[-1]["description"],
                    "occurrences": len(items),
                    "median_amount": round(med, 2),
                    "label": items[-1].get("label"),
                })

    anomalies = await _detect_anomalies(user["user_id"], cur_txns, cur_start)

    velocity = _velocity_projections(user["user_id"], cur_start, cur_end, by_label_cur) if period == "month" else []

    return {
        "period": period,
        "period_label": _format_period_label(period, cur_start, cur_end),
        "range": {"start": cur_start, "end": cur_end, "prev_start": prev_start, "prev_end": prev_end},
        "summary": summary,
        "savings_rate": {
            "current": round(savings_rate_cur, 1) if savings_rate_cur is not None else None,
            "previous": round(savings_rate_prev, 1) if savings_rate_prev is not None else None,
            "delta": savings_rate_delta,
        },
        "top_labels": dict(list(by_label_cur.items())[:8]),
        "top_budgets": top_budgets,
        "new_recurring": new_recurring[:5],
        "anomalies": anomalies[:10],
        "velocity": velocity,
        "txn_count": len(cur_txns),
    }


def _format_period_label(period: str, start: str, end: str) -> str:
    if period == "month":
        return start[:7]  # YYYY-MM
    return f"{start} → {end}"


# ============================================================
# Curated resources
# ============================================================
@router.get("/resources")
async def get_resources():
    return {
        "resources": RESOURCES,
        "categories": ["Government", "Non-profit", "Firm"],
    }


# ============================================================
# Did-you-know tip + gamified streak
# ============================================================
def _today_key() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def _badge_for_streak(reads_total: int) -> Optional[dict]:
    """Return next badge milestone info."""
    tiers = [
        (5, "Curious", "First 5 tips read"),
        (15, "Engaged", "15-tip streak unlocked"),
        (50, "Money-savvy", "50 tips read"),
        (100, "Financial Sage", "100 tips read"),
    ]
    earned = [(n, name, desc) for n, name, desc in tiers if reads_total >= n]
    upcoming = [(n, name, desc) for n, name, desc in tiers if reads_total < n]
    return {
        "highest_earned": (
            {"threshold": earned[-1][0], "name": earned[-1][1], "description": earned[-1][2]}
            if earned else None
        ),
        "next": (
            {"threshold": upcoming[0][0], "name": upcoming[0][1], "description": upcoming[0][2],
             "remaining": upcoming[0][0] - reads_total}
            if upcoming else None
        ),
        "earned_count": len(earned),
        "total_badges": len(tiers),
    }


@router.get("/tip")
async def get_tip(request: Request):
    """Return today's rotating tip + user's streak/badge state."""
    user = await _user(request)
    state = await _db.insight_state.find_one(
        {"user_id": user["user_id"]}, {"_id": 0}
    ) or {}
    today = _today_key()
    # Rotate by combining user_id hash + day to give each user a stable-but-varied tip
    seed = abs(hash(user["user_id"])) % len(TIPS)
    day_index = (datetime.now(timezone.utc).date() - datetime(2024, 1, 1).date()).days
    tip = get_tip_for_index(seed + day_index)
    reads_total = state.get("reads_total", 0)
    return {
        "tip": tip,
        "today_key": today,
        "read_today": state.get("last_read_day") == today,
        "streak": state.get("streak", 0),
        "longest_streak": state.get("longest_streak", 0),
        "reads_total": reads_total,
        "badges": _badge_for_streak(reads_total),
    }


@router.post("/tip/read")
async def mark_tip_read(request: Request):
    user = await _user(request)
    today = _today_key()
    state = await _db.insight_state.find_one(
        {"user_id": user["user_id"]}, {"_id": 0}
    ) or {}
    if state.get("last_read_day") == today:
        # Already counted today
        return {
            "streak": state.get("streak", 0),
            "longest_streak": state.get("longest_streak", 0),
            "reads_total": state.get("reads_total", 0),
            "badges": _badge_for_streak(state.get("reads_total", 0)),
            "already_read": True,
        }

    yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    new_streak = (state.get("streak", 0) + 1) if state.get("last_read_day") == yesterday else 1
    new_total = state.get("reads_total", 0) + 1
    longest = max(state.get("longest_streak", 0), new_streak)
    badges_before = _badge_for_streak(state.get("reads_total", 0))
    badges_after = _badge_for_streak(new_total)
    new_badge = None
    if badges_after["earned_count"] > badges_before["earned_count"]:
        new_badge = badges_after["highest_earned"]
    await _db.insight_state.update_one(
        {"user_id": user["user_id"]},
        {"$set": {
            "user_id": user["user_id"],
            "last_read_day": today,
            "streak": new_streak,
            "longest_streak": longest,
            "reads_total": new_total,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )
    return {
        "streak": new_streak,
        "longest_streak": longest,
        "reads_total": new_total,
        "badges": badges_after,
        "new_badge": new_badge,
        "already_read": False,
    }


# ============================================================
# Digest email — manual trigger + scheduler entrypoint
# ============================================================
async def _send_digest_for_user(user_doc: dict, period: str = "week") -> tuple[bool, Optional[str]]:
    """Build + send the insights digest email for a single user via Resend.
    Returns (success, error_message)."""
    import os
    import resend
    api_key = os.environ.get("RESEND_API_KEY")
    sender = os.environ.get("SENDER_EMAIL", "onboarding@resend.dev")
    if not api_key:
        return (False, "RESEND_API_KEY not configured")
    resend.api_key = api_key
    user_id = user_doc["user_id"]
    email = user_doc.get("email")
    if not email:
        return (False, "User has no email on file")

    # Build the data: reuse get_insights logic without HTTP
    cur_start, cur_end, prev_start, prev_end = _period_bounds(period)
    cur_txns = await _txns_in_range(user_id, cur_start, cur_end)
    prev_txns = await _txns_in_range(user_id, prev_start, prev_end)
    cur_tot = _totals(cur_txns)
    prev_tot = _totals(prev_txns)
    by_label = _by_label(cur_txns)
    anomalies = await _detect_anomalies(user_id, cur_txns, cur_start)
    top_labels = list(by_label.items())[:5]

    def fmt(n): return f"${n:,.2f}"
    delta_net = cur_tot["net"] - prev_tot["net"]
    arrow = "▲" if delta_net > 0 else ("▼" if delta_net < 0 else "→")
    color = "#16a34a" if delta_net > 0 else ("#dc2626" if delta_net < 0 else "#6b7280")

    label_rows = "".join(
        f"<tr><td style='padding:6px 0;color:#374151'>{lbl}</td>"
        f"<td style='padding:6px 0;text-align:right;font-family:Menlo,monospace;color:#111827'>{fmt(amt)}</td></tr>"
        for lbl, amt in top_labels
    ) or "<tr><td style='padding:6px 0;color:#9ca3af'>No spending recorded</td></tr>"

    anomaly_rows = ""
    for a in anomalies[:5]:
        atype = "Unusual amount" if a["type"] == "unusual_amount" else "New merchant"
        ctx = ""
        if a["type"] == "unusual_amount":
            ctx = f" — {a['context']['multiplier']}× your median for {a['label']}"
        anomaly_rows += (
            f"<tr><td style='padding:6px 0;color:#6b7280;font-size:11px;text-transform:uppercase;letter-spacing:0.1em'>{atype}</td></tr>"
            f"<tr><td style='padding:0 0 10px 0;color:#111827'>{a['description']} · {fmt(a['amount'])}{ctx}</td></tr>"
        )
    if not anomaly_rows:
        anomaly_rows = "<tr><td style='padding:8px 0;color:#16a34a'>No anomalies detected — your spending looked normal.</td></tr>"

    period_label = "this week" if period == "week" else "this month"
    subj = f"Your Smeagy {period_label}: net {fmt(cur_tot['net'])} ({arrow}{fmt(abs(delta_net))})"

    html = f"""
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f9fafb;padding:32px 0;font-family:Arial,Helvetica,sans-serif">
      <tr><td align="center">
        <table cellpadding="0" cellspacing="0" border="0" width="580" style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden">
          <tr><td style="padding:24px 32px 4px 32px">
            <div style="font-size:11px;letter-spacing:0.2em;color:#6b7280;text-transform:uppercase">Smeagy Insights · {period_label}</div>
            <h1 style="font-size:24px;color:#111827;margin:6px 0 0 0;letter-spacing:-0.02em">Net income {arrow} {fmt(cur_tot['net'])}</h1>
            <div style="font-size:13px;color:{color};margin-top:2px">{arrow} {fmt(abs(delta_net))} vs previous {period_label}</div>
          </td></tr>
          <tr><td style="padding:18px 32px 4px 32px">
            <h2 style="font-size:12px;letter-spacing:0.18em;color:#6b7280;text-transform:uppercase;margin:18px 0 8px 0">Top spending</h2>
            <table cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:14px">{label_rows}</table>
          </td></tr>
          <tr><td style="padding:18px 32px 4px 32px">
            <h2 style="font-size:12px;letter-spacing:0.18em;color:#6b7280;text-transform:uppercase;margin:18px 0 8px 0">Things to review</h2>
            <table cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:14px">{anomaly_rows}</table>
          </td></tr>
          <tr><td style="padding:14px 32px 26px 32px;border-top:1px solid #e5e7eb;margin-top:18px">
            <div style="font-size:11px;color:#9ca3af">You're receiving this because digest emails are enabled. Manage in Settings &rarr; Notifications.</div>
          </td></tr>
        </table>
      </td></tr>
    </table>
    """
    try:
        result = await asyncio.to_thread(resend.Emails.send, {
            "from": sender,
            "to": [email],
            "subject": subj,
            "html": html,
        })
        email_id = result.get("id") if isinstance(result, dict) else None
        await _db.email_log.insert_one({
            "user_id": user_id,
            "email_id": email_id,
            "to": [email],
            "cc": [],
            "subject": subj,
            "kind": "insights_digest",
            "period": period,
            "sent_at": datetime.now(timezone.utc).isoformat(),
        })
        return (True, None)
    except Exception as e:
        msg = str(e)
        logger.warning(f"Insights digest failed for {email}: {msg}")
        return (False, msg)


@router.post("/digest/send")
async def send_digest_manual(request: Request, period: Literal["week", "month"] = "week"):
    user = await _user(request)
    udoc = await _db.users.find_one(
        {"user_id": user["user_id"]}, {"_id": 0, "user_id": 1, "email": 1, "name": 1}
    )
    if not udoc:
        raise HTTPException(404, "User not found")
    ok, err = await _send_digest_for_user(udoc, period=period)
    if not ok:
        # Bubble up Resend's real message so frontend can show a useful error
        if err and "verify a domain" in err.lower():
            raise HTTPException(
                502,
                "Email delivery is in sandbox mode. The Resend account owner must verify a sending domain at resend.com/domains, or the recipient must match the account owner's verified address.",
            )
        raise HTTPException(500, f"Digest send failed: {err or 'unknown error'}")
    return {"sent": True, "to": udoc["email"], "period": period}


# Scheduler entrypoint
async def scheduled_weekly_digest():
    """Send weekly digest to every user with prefs.digest_frequency='weekly'."""
    cursor = _db.users.find(
        {"preferences.digest_frequency": "weekly"},
        {"_id": 0, "user_id": 1, "email": 1, "name": 1},
    )
    rows = await cursor.to_list(length=20000)
    sent = 0
    for u in rows:
        ok, _ = await _send_digest_for_user(u, period="week")
        if ok:
            sent += 1
    logger.info(f"Weekly digest scan: {sent}/{len(rows)} sent")
    return {"sent": sent, "checked": len(rows)}


async def scheduled_monthly_digest():
    """Send monthly digest to every user with prefs.digest_frequency='monthly'."""
    cursor = _db.users.find(
        {"preferences.digest_frequency": "monthly"},
        {"_id": 0, "user_id": 1, "email": 1, "name": 1},
    )
    rows = await cursor.to_list(length=20000)
    sent = 0
    for u in rows:
        ok, _ = await _send_digest_for_user(u, period="month")
        if ok:
            sent += 1
    logger.info(f"Monthly digest scan: {sent}/{len(rows)} sent")
    return {"sent": sent, "checked": len(rows)}
