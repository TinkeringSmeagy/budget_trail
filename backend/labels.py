"""
User-defined fine-grained category labels.
Each label maps to a P&L bucket (revenue/fixed_cost/discretionary/asset).
Defaults are seeded per-user on first read.
"""
import uuid
import re
import logging
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/labels")
_db = None


def attach_db(db):
    global _db
    _db = db


BUCKETS = ["revenue", "fixed_cost", "discretionary", "asset", "uncategorized"]


# ---- Default labels seeded for each new user ----
# (name, bucket, keywords, mcc_codes)
DEFAULT_LABELS: list[tuple[str, str, list[str], list[str]]] = [
    # ---- Revenue ----
    ("Salary",           "revenue",       ["salary", "payroll", "paycheck", "wages", "direct deposit"], ["6011"]),
    ("Refunds",          "revenue",       ["refund", "return credit", "rebate"], []),
    ("Interest",         "revenue",       ["interest credit", "interest earned", "dividend"], []),
    ("Investment Income","revenue",       ["dividend", "capital gain", "distribution"], []),
    ("Other Income",     "revenue",       ["bonus", "gift received", "reimbursement", "tax refund"], []),

    # ---- Fixed costs ----
    ("Rent/Mortgage",    "fixed_cost",    ["rent", "mortgage", "lease payment"], ["6513"]),
    ("Utilities",        "fixed_cost",    ["electric", "water bill", "gas company", "power bill", "city of"], ["4900"]),
    ("Internet/Phone",   "fixed_cost",    ["comcast", "xfinity", "verizon", "at&t", "t-mobile", "internet", "phone bill", "spectrum"], ["4814"]),
    ("Insurance",        "fixed_cost",    ["insurance", "geico", "state farm", "progressive", "allstate"], ["6300"]),
    ("Subscriptions",    "fixed_cost",    ["netflix", "spotify", "icloud", "youtube premium", "hulu", "disney+", "subscription", "patreon"], []),
    ("Loan Payment",     "fixed_cost",    ["loan payment", "student loan", "auto loan"], ["6010"]),
    ("HOA",              "fixed_cost",    ["hoa", "homeowner association"], []),
    ("Gym/Fitness",      "fixed_cost",    ["gym", "planet fitness", "equinox", "peloton"], ["7997"]),

    # ---- Discretionary ----
    ("Groceries",        "discretionary", ["kroger", "safeway", "whole foods", "trader joe", "publix", "aldi", "wegmans", "grocery", "supermarket", "wm supercenter", "walmart neighborhood", "h-e-b", "food lion"], ["5411"]),
    ("Dining Out",       "discretionary", ["restaurant", "doordash", "grubhub", "ubereats", "uber eats", "chipotle", "panera", "olive garden", "applebee", "mcdonald", "burger king", "wendys", "taco bell"], ["5812"]),
    ("Coffee/Snacks",    "discretionary", ["starbucks", "dunkin", "peet", "coffee", "cafe ", "tim hortons"], ["5814"]),
    ("Entertainment",    "discretionary", ["amc", "regal", "movie", "cinema", "steam", "playstation", "nintendo", "xbox", "concert", "ticketmaster", "stubhub"], ["7832", "7922"]),
    ("Shopping",         "discretionary", ["amazon", "target", "best buy", "macy", "nordstrom", "ebay", "etsy", "wayfair", "ikea", "marshalls", "tj maxx", "merchandise"], ["5311", "5651", "5651"]),
    ("Transportation",   "discretionary", ["uber", "lyft", "metro", "transit", "parking", "toll", "bus fare"], ["4111", "4121"]),
    ("Fuel",             "discretionary", ["shell", "chevron", "exxon", "bp ", "gas station", "speedway", "valero", "mobil", "marathon"], ["5541", "5542"]),
    ("Travel",           "discretionary", ["airline", "delta", "united air", "american air", "southwest", "hotel", "marriott", "hilton", "airbnb", "vrbo", "expedia"], ["4511", "7011"]),
    ("Healthcare",       "discretionary", ["pharmacy", "cvs", "walgreens", "rite aid", "doctor", "clinic", "hospital", "medical"], ["5912", "8011", "8021", "8062"]),
    ("Personal Care",    "discretionary", ["barber", "salon", "spa", "nails", "haircut"], ["7230"]),
    ("Pets",             "discretionary", ["petco", "petsmart", "vet", "chewy"], ["0742"]),
    ("Childcare",        "discretionary", ["daycare", "babysitter", "preschool", "school tuition"], ["8351"]),
    ("Gifts",            "discretionary", ["gift", "flowers", "1-800-flowers"], ["5992"]),
    ("Home Improvement", "discretionary", ["home depot", "lowes", "ace hardware", "menards"], ["5200", "5211"]),
    ("Fees",             "discretionary", ["overdraft", "late fee", "service charge", "atm fee", "annual fee"], []),
    ("Other",            "discretionary", [], []),

    # ---- Asset ----
    ("Savings Transfer", "asset",         ["transfer to savings", "savings transfer", "funds transfer", "transfer"], []),
    ("Investments",      "asset",         ["vanguard", "fidelity", "schwab", "robinhood", "401k", "ira", "etf", "bond", "brokerage"], ["6211"]),
    ("Crypto",           "asset",         ["coinbase", "binance", "kraken", "crypto", "bitcoin"], []),
    ("Other Asset",      "asset",         [], []),
]


# ---- Pydantic models ----
class LabelIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    bucket: str
    keywords: List[str] = []
    mcc_codes: List[str] = []


class LabelUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=60)
    bucket: Optional[str] = None
    keywords: Optional[List[str]] = None
    mcc_codes: Optional[List[str]] = None


class LabelOut(BaseModel):
    id: str
    name: str
    bucket: str
    keywords: List[str]
    mcc_codes: List[str]
    is_default: bool
    sort_order: int


# ---- Auth helper ----
async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


# ---- Seeding ----
async def ensure_seeded(user_id: str):
    """Idempotently seed default labels for a user."""
    count = await _db.user_labels.count_documents({"user_id": user_id})
    if count > 0:
        return
    now = datetime.now(timezone.utc).isoformat()
    docs = []
    for i, (name, bucket, kws, mccs) in enumerate(DEFAULT_LABELS):
        docs.append({
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "name": name,
            "bucket": bucket,
            "keywords": kws,
            "mcc_codes": mccs,
            "is_default": True,
            "sort_order": i,
            "created_at": now,
        })
    if docs:
        await _db.user_labels.insert_many(docs)
    logger.info(f"Seeded {len(docs)} default labels for user {user_id}")


def _doc_to_public(d: dict) -> dict:
    return {
        "id": d["id"],
        "name": d["name"],
        "bucket": d["bucket"],
        "keywords": d.get("keywords", []),
        "mcc_codes": d.get("mcc_codes", []),
        "is_default": d.get("is_default", False),
        "sort_order": d.get("sort_order", 999),
    }


# ---- Endpoints ----
@router.get("", response_model=List[LabelOut])
async def list_labels(request: Request):
    user = await _user(request)
    await ensure_seeded(user["user_id"])
    rows = await _db.user_labels.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort([("sort_order", 1), ("name", 1)]).to_list(length=500)
    return [LabelOut(**_doc_to_public(r)) for r in rows]


@router.post("", response_model=LabelOut)
async def create_label(body: LabelIn, request: Request):
    user = await _user(request)
    if body.bucket not in BUCKETS:
        raise HTTPException(400, f"Invalid bucket. Must be one of {BUCKETS}")
    name = body.name.strip()
    existing = await _db.user_labels.find_one(
        {"user_id": user["user_id"], "name": re.compile(f"^{re.escape(name)}$", re.IGNORECASE)},
        {"_id": 0, "id": 1},
    )
    if existing:
        raise HTTPException(409, "A label with this name already exists")
    max_sort = await _db.user_labels.find(
        {"user_id": user["user_id"]}, {"_id": 0, "sort_order": 1}
    ).sort("sort_order", -1).limit(1).to_list(length=1)
    next_sort = (max_sort[0]["sort_order"] + 1) if max_sort else 0
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "name": name,
        "bucket": body.bucket,
        "keywords": [k.strip().lower() for k in body.keywords if k.strip()],
        "mcc_codes": [m.strip() for m in body.mcc_codes if m.strip()],
        "is_default": False,
        "sort_order": next_sort,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await _db.user_labels.insert_one(doc)
    return LabelOut(**_doc_to_public(doc))


@router.patch("/{label_id}", response_model=LabelOut)
async def update_label(label_id: str, body: LabelUpdate, request: Request):
    user = await _user(request)
    label = await _db.user_labels.find_one(
        {"id": label_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not label:
        raise HTTPException(404, "Label not found")
    update = {}
    rename_from = None
    if body.name is not None and body.name.strip() != label["name"]:
        new_name = body.name.strip()
        dup = await _db.user_labels.find_one(
            {
                "user_id": user["user_id"],
                "name": re.compile(f"^{re.escape(new_name)}$", re.IGNORECASE),
                "id": {"$ne": label_id},
            },
            {"_id": 0, "id": 1},
        )
        if dup:
            raise HTTPException(409, "Another label with this name already exists")
        rename_from = label["name"]
        update["name"] = new_name
    if body.bucket is not None:
        if body.bucket not in BUCKETS:
            raise HTTPException(400, "Invalid bucket")
        update["bucket"] = body.bucket
    if body.keywords is not None:
        update["keywords"] = [k.strip().lower() for k in body.keywords if k.strip()]
    if body.mcc_codes is not None:
        update["mcc_codes"] = [m.strip() for m in body.mcc_codes if m.strip()]
    if update:
        await _db.user_labels.update_one({"id": label_id}, {"$set": update})
        # If renamed, update referencing transactions + rules
        if rename_from:
            await _db.transactions.update_many(
                {"user_id": user["user_id"], "label": rename_from},
                {"$set": {"label": update["name"]}},
            )
            await _db.category_rules.update_many(
                {"user_id": user["user_id"], "label": rename_from},
                {"$set": {"label": update["name"]}},
            )
        # If bucket changed, propagate to transactions tagged with this label
        if "bucket" in update:
            await _db.transactions.update_many(
                {"user_id": user["user_id"], "label": label["name"] if not rename_from else update["name"]},
                {"$set": {"category": update["bucket"]}},
            )
    fresh = await _db.user_labels.find_one({"id": label_id}, {"_id": 0})
    return LabelOut(**_doc_to_public(fresh))


@router.delete("/{label_id}")
async def delete_label(label_id: str, request: Request):
    user = await _user(request)
    label = await _db.user_labels.find_one(
        {"id": label_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not label:
        raise HTTPException(404, "Label not found")
    # Clear label on referencing transactions (keep their bucket for P&L continuity)
    await _db.transactions.update_many(
        {"user_id": user["user_id"], "label": label["name"]},
        {"$set": {"label": None}},
    )
    await _db.category_rules.delete_many(
        {"user_id": user["user_id"], "label": label["name"]}
    )
    await _db.user_labels.delete_one({"id": label_id})
    return {"ok": True}


# ============================================================
# Categorization engine (label + bucket suggestion)
# ============================================================

# MCC ranges (for prefix/range matching)
_HEALTHCARE_RANGE = (8000, 8099)
_TRAVEL_AIRLINE_RANGE = (4500, 4599)
_TRAVEL_HOTEL_RANGE = (3500, 3999)  # Hotel lodging codes (Marriott, Hilton)


def _mcc_label_default(mcc: str) -> Optional[tuple[str, str]]:
    """Fallback MCC→(label, bucket) for codes not in user keyword maps."""
    if not mcc:
        return None
    try:
        m = int(mcc)
    except ValueError:
        return None
    if _HEALTHCARE_RANGE[0] <= m <= _HEALTHCARE_RANGE[1]:
        return ("Healthcare", "discretionary")
    if _TRAVEL_AIRLINE_RANGE[0] <= m <= _TRAVEL_AIRLINE_RANGE[1]:
        return ("Travel", "discretionary")
    if _TRAVEL_HOTEL_RANGE[0] <= m <= _TRAVEL_HOTEL_RANGE[1]:
        return ("Travel", "discretionary")
    return None


async def suggest_label(
    user_id: str,
    description: str,
    amount: float,
    mcc: Optional[str] = None,
    bank_category_raw: Optional[str] = None,
    user_rules: Optional[list[dict]] = None,
    user_labels: Optional[list[dict]] = None,
) -> dict:
    """
    Smart label + bucket suggestion.
    Returns: {label, bucket, source}
    source ∈ {user_rule, history, mcc, label_keyword, bank_mapped, sign_heuristic, uncategorized}
    """
    await ensure_seeded(user_id)
    if user_labels is None:
        user_labels = await _db.user_labels.find(
            {"user_id": user_id}, {"_id": 0}
        ).to_list(length=500)
    by_name = {l["name"].lower(): l for l in user_labels}
    text = (description or "").lower()

    # 1) User-defined rules
    if user_rules:
        for r in user_rules:
            pat = (r.get("pattern") or "").strip().lower()
            if not pat:
                continue
            try:
                hit = pat in text or bool(re.search(pat, text))
            except re.error:
                hit = pat in text
            if hit:
                lbl = r.get("label")
                if lbl and lbl.lower() in by_name:
                    bk = by_name[lbl.lower()]["bucket"]
                    return {"label": lbl, "bucket": bk, "source": "user_rule"}
                bk = r.get("category")
                if bk in BUCKETS:
                    return {"label": None, "bucket": bk, "source": "user_rule"}

    # 2) History — exact normalised description match
    if description:
        # Build same dedup hash key approach (normalised desc)
        norm = re.sub(r"\s+", " ", text).strip()
        if norm:
            # Try to find any prior transaction with same normalised description and a label
            sample = await _db.transactions.find(
                {"user_id": user_id, "desc_norm": norm, "label": {"$ne": None}},
                {"_id": 0, "label": 1, "category": 1},
            ).limit(20).to_list(length=20)
            if sample:
                # most-frequent label
                from collections import Counter
                lbl, _ = Counter([s["label"] for s in sample if s.get("label")]).most_common(1)[0]
                if lbl and lbl.lower() in by_name:
                    return {"label": lbl, "bucket": by_name[lbl.lower()]["bucket"], "source": "history"}

    # 3) MCC code match against user_labels
    if mcc:
        mcc_s = str(mcc).strip()
        for l in user_labels:
            if mcc_s in (l.get("mcc_codes") or []):
                return {"label": l["name"], "bucket": l["bucket"], "source": "mcc"}
        fallback = _mcc_label_default(mcc_s)
        if fallback:
            name, bucket = fallback
            if name.lower() in by_name:
                return {"label": name, "bucket": by_name[name.lower()]["bucket"], "source": "mcc"}
            return {"label": name, "bucket": bucket, "source": "mcc"}

    # 4) Bank-provided category column → match to user label by name (case-insensitive)
    if bank_category_raw:
        bk = bank_category_raw.strip().lower()
        if bk and bk not in {"pending", "uncategorized", "other", "nan"}:
            if bk in by_name:
                return {"label": by_name[bk]["name"], "bucket": by_name[bk]["bucket"], "source": "bank_mapped"}
            # Try first word (e.g., "Groceries / Pharmacy")
            first = bk.split("/")[0].split(",")[0].strip()
            if first in by_name:
                return {"label": by_name[first]["name"], "bucket": by_name[first]["bucket"], "source": "bank_mapped"}

    # 5) Label keyword scan (longest-keyword-wins)
    best: Optional[tuple[int, dict, str]] = None
    for l in user_labels:
        for kw in (l.get("keywords") or []):
            k = kw.strip().lower()
            if not k:
                continue
            if k in text:
                score = len(k)
                if not best or score > best[0]:
                    best = (score, l, k)
    if best:
        _, l, _ = best
        return {"label": l["name"], "bucket": l["bucket"], "source": "label_keyword"}

    # 6) Sign heuristic — positive amounts are likely income
    if amount > 0:
        if "salary" in by_name:
            return {"label": "Salary", "bucket": "revenue", "source": "sign_heuristic"}
        return {"label": None, "bucket": "revenue", "source": "sign_heuristic"}

    return {"label": None, "bucket": "uncategorized", "source": "uncategorized"}
