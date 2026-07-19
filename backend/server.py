"""
Smeagy Ledger backend.
Routes:
  /api/auth/*         - Auth (email/pw + Emergent Google)
  /api/csv/preview    - Parse CSV headers + sample rows
  /api/csv/import     - Import with column mapping
  /api/transactions   - List + update (category, comment)
  /api/transactions/{id}/receipt - Upload receipt
  /api/receipts/{id}/download    - Stream receipt
  /api/pl             - P&L summary aggregation
"""
import os
import io
import csv
import re
import uuid
import hashlib
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List

import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, UploadFile, File, Form, HTTPException, Request, Depends, Response, Query
from fastapi.responses import StreamingResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import auth as auth_module
import subscription as subscription_module
import exports as exports_module
import rules as rules_module
import contacts as contacts_module
import email_service as email_module
import reports as reports_module
import spending as spending_module
import shares as shares_module
import preferences as preferences_module
import labels as labels_module
import budgets as budgets_module
import recurring as recurring_module
import jobs as jobs_module
import insights as insights_module
import receipt_scanner as receipt_scanner_module
import password_reset as password_reset_module
import telemetry as telemetry_module
from encryption import encrypt_str, decrypt_str, encrypt_float, decrypt_float
from storage import init_storage, put_object, get_object, APP_NAME
from categorize import CATEGORIES


def _fingerprint(user_id: str, date_iso: str, desc: str, amount: float) -> str:
    """Stable hash for dedup."""
    raw = f"{user_id}|{date_iso}|{desc.strip().lower()}|{amount:.2f}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


# Strip ANY leading status prefix in date cells (PENDING - , POSTED - , etc.)
_DATE_PREFIX_RE = re.compile(r"^[A-Z][A-Z _-]{2,20}-\s*", re.IGNORECASE)
# Match amount: optional sign (with or without spaces), optional currency symbol,
# digits with optional thousand separators and decimal. Also support parens for negatives.
_CURRENCY_CHARS = "$€£¥₹"


def _parse_amount(raw) -> Optional[float]:
    """Parse messy amount strings: '- $18.94', '+ $10.37', '(45.00)', '€1,234.56', etc.
    Returns float or None if unparseable / empty.
    """
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in {"nan", "none", "null", "-", "—"}:
        return None
    # Parentheses indicate negative
    neg = False
    if s.startswith("(") and s.endswith(")"):
        neg = True
        s = s[1:-1].strip()
    # Detect leading + or - even with spaces after
    if s.startswith("-"):
        neg = not neg
        s = s[1:].strip()
    elif s.startswith("+"):
        s = s[1:].strip()
    # Remove currency symbols, commas, internal spaces
    for c in _CURRENCY_CHARS:
        s = s.replace(c, "")
    s = s.replace(",", "").replace(" ", "")
    # Strip non-numeric trailing tags like "DR"/"CR" if present
    m = re.match(r"^([0-9]*\.?[0-9]+)", s)
    if not m:
        return None
    try:
        val = float(m.group(1))
    except ValueError:
        return None
    return -val if neg else val


def _parse_date(raw) -> Optional[str]:
    """Parse date cells, stripping leading status prefixes like 'PENDING - '.
    Returns ISO date (YYYY-MM-DD) or None.
    """
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in {"nan", "none"}:
        return None
    # Strip leading "PENDING - ", "POSTED - ", etc.
    s = _DATE_PREFIX_RE.sub("", s).strip()
    parsed = pd.to_datetime(s, errors="coerce")
    if pd.isna(parsed):
        # Try common US format explicitly
        parsed = pd.to_datetime(s, errors="coerce", dayfirst=False)
    if pd.isna(parsed):
        return None
    return parsed.date().isoformat()

# Setup
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]
auth_module.attach_db(db)
subscription_module.attach_db(db)
exports_module.attach_db(db)
rules_module.attach_db(db)
contacts_module.attach_db(db)
email_module.attach_db(db)
reports_module.attach_db(db)
spending_module.attach_db(db)
shares_module.attach_db(db)
preferences_module.attach_db(db)
labels_module.attach_db(db)
budgets_module.attach_db(db)
recurring_module.attach_db(db)
jobs_module.attach_db(db)
insights_module.attach_db(db)
receipt_scanner_module.attach_db(db)
password_reset_module.attach_db(db)
telemetry_module.attach_db(db)
telemetry_module.configure_json_logging()

app = FastAPI(title="Smeagy Ledger")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s - %(message)s")
logger = logging.getLogger(__name__)


# -------- Auth dependency --------
async def get_user(request: Request) -> dict:
    return await auth_module.current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


# -------- Models --------
class TxnUpdate(BaseModel):
    category: Optional[str] = None
    comment: Optional[str] = None
    label: Optional[str] = None  # fine-grained label name; "" or null to clear


class ColumnMapping(BaseModel):
    date_col: str
    description_col: str
    amount_col: str
    type_col: Optional[str] = None  # debit/credit indicator column (optional)
    debit_negative: bool = True  # if amounts in debit column are negative


# -------- Helpers --------
def _txn_to_public(doc: dict) -> dict:
    return {
        "id": doc["id"],
        "date": doc["date"],
        "description": decrypt_str(doc.get("description_enc")) or "",
        "amount": decrypt_float(doc.get("amount_enc")) or 0.0,
        "category": doc.get("category", "uncategorized"),
        "label": doc.get("label"),
        "mcc": doc.get("mcc"),
        "comment": decrypt_str(doc.get("comment_enc")),
        "receipt_id": doc.get("receipt_id"),
        "source_file": doc.get("source_file"),
        "created_at": doc.get("created_at"),
    }


def _norm_desc(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").lower()).strip()


# -------- CSV --------
@api.post("/csv/preview")
async def csv_preview(file: UploadFile = File(...), user=Depends(get_user)):
    raw = await file.read()
    try:
        text = raw.decode("utf-8", errors="replace")
        sample = pd.read_csv(io.StringIO(text), nrows=5)
    except Exception as e:
        raise HTTPException(400, f"Could not parse CSV: {e}")
    return {
        "columns": [str(c) for c in sample.columns.tolist()],
        "sample": sample.fillna("").astype(str).to_dict(orient="records"),
        "filename": file.filename,
    }


@api.post("/csv/import")
async def csv_import(
    file: UploadFile = File(...),
    date_col: str = Form(...),
    description_col: str = Form(...),
    amount_col: str = Form(...),
    bank_category_col: Optional[str] = Form(None),
    mcc_col: Optional[str] = Form(None),
    user=Depends(get_user),
):
    raw = await file.read()
    try:
        text = raw.decode("utf-8", errors="replace")
        df = pd.read_csv(io.StringIO(text))
    except Exception as e:
        raise HTTPException(400, f"Could not parse CSV: {e}")

    missing = [c for c in [date_col, description_col, amount_col] if c not in df.columns]
    if missing:
        raise HTTPException(400, f"Missing columns: {missing}")

    # Load user-defined rules and labels
    user_rules = await rules_module.fetch_user_rules(user["user_id"])
    await labels_module.ensure_seeded(user["user_id"])
    user_labels = await db.user_labels.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(length=500)

    # Existing fingerprints for dedup
    existing = await db.transactions.find(
        {"user_id": user["user_id"]}, {"_id": 0, "fingerprint": 1}
    ).to_list(length=100000)
    existing_fps = {d["fingerprint"] for d in existing if d.get("fingerprint")}

    docs = []
    skipped = 0
    duplicates = 0
    skip_reasons: dict[str, int] = {}
    skip_samples: list[dict] = []
    batch_fps: set[str] = set()
    cat_sources: dict[str, int] = {
        "bank_mapped": 0, "user_rule": 0, "history": 0, "mcc": 0,
        "label_keyword": 0, "sign_heuristic": 0, "uncategorized": 0,
    }

    def _note_skip(reason: str, row_idx: int, raw_row: dict):
        nonlocal skipped
        skipped += 1
        skip_reasons[reason] = skip_reasons.get(reason, 0) + 1
        if len(skip_samples) < 5:
            skip_samples.append({
                "row": int(row_idx) + 2,
                "reason": reason,
                "data": {k: str(v)[:80] for k, v in raw_row.items() if k in [date_col, description_col, amount_col]},
            })

    for idx, row in df.iterrows():
        raw_row = row.to_dict()
        desc_raw = row.get(description_col)
        amt_parsed = _parse_amount(row.get(amount_col))
        date_iso = _parse_date(row.get(date_col))

        if date_iso is None:
            _note_skip("invalid_date", idx, raw_row)
            continue
        if amt_parsed is None:
            _note_skip("invalid_amount", idx, raw_row)
            continue
        desc = "" if desc_raw is None else str(desc_raw).strip()
        if desc.lower() in {"nan", ""}:
            _note_skip("blank_description", idx, raw_row)
            continue

        fp = _fingerprint(user["user_id"], date_iso, desc, amt_parsed)
        if fp in existing_fps or fp in batch_fps:
            duplicates += 1
            continue
        batch_fps.add(fp)

        mcc_val = None
        if mcc_col and mcc_col in df.columns:
            m = row.get(mcc_col)
            if m is not None and str(m).strip().lower() not in {"", "nan", "none"}:
                mcc_s = str(m).strip()
                # pandas may have inferred numeric column → strip trailing '.0'
                if mcc_s.endswith(".0"):
                    mcc_s = mcc_s[:-2]
                mcc_val = mcc_s

        bank_raw = None
        if bank_category_col and bank_category_col in df.columns:
            b = row.get(bank_category_col)
            if b is not None and str(b).strip().lower() not in {"", "nan", "none"}:
                bank_raw = str(b).strip()

        sugg = await labels_module.suggest_label(
            user_id=user["user_id"],
            description=desc,
            amount=amt_parsed,
            mcc=mcc_val,
            bank_category_raw=bank_raw,
            user_rules=user_rules,
            user_labels=user_labels,
        )
        cat_sources[sugg["source"]] = cat_sources.get(sugg["source"], 0) + 1
        docs.append({
            "id": str(uuid.uuid4()),
            "user_id": user["user_id"],
            "date": date_iso,
            "fingerprint": fp,
            "description_enc": encrypt_str(desc),
            "desc_norm": _norm_desc(desc),
            "amount_enc": encrypt_float(amt_parsed),
            "category": sugg["bucket"],
            "label": sugg["label"],
            "mcc": mcc_val,
            "bank_category_raw": bank_raw,
            "comment_enc": None,
            "receipt_id": None,
            "source_file": file.filename,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

    if docs:
        await db.transactions.insert_many(docs)
    return {
        "imported": len(docs),
        "skipped": skipped,
        "duplicates_skipped": duplicates,
        "skip_reasons": skip_reasons,
        "skip_samples": skip_samples,
        "categorization": cat_sources,
        "filename": file.filename,
    }


# Re-apply user rules + label suggestions to existing transactions.
# If the user has more than `jobs_module.ASYNC_THRESHOLD` transactions, returns
# a job_id immediately and processes in the background. Otherwise runs inline.
@api.post("/transactions/recategorize")
async def recategorize_all(user=Depends(get_user)):
    total = await db.transactions.count_documents({"user_id": user["user_id"]})
    if total > jobs_module.ASYNC_THRESHOLD:
        job_id = await jobs_module.create_job(user["user_id"], "recategorize", total=total)
        jobs_module.schedule(jobs_module.run_recategorize_job(user["user_id"], job_id))
        return {"async": True, "job_id": job_id, "total": total}

    # Inline (small dataset)
    user_rules = await rules_module.fetch_user_rules(user["user_id"])
    await labels_module.ensure_seeded(user["user_id"])
    user_labels = await db.user_labels.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(length=500)
    rows = await db.transactions.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(length=100000)
    updated = 0
    for d in rows:
        desc = decrypt_str(d.get("description_enc")) or ""
        amt = decrypt_float(d.get("amount_enc")) or 0.0
        sugg = await labels_module.suggest_label(
            user_id=user["user_id"],
            description=desc,
            amount=amt,
            mcc=d.get("mcc"),
            bank_category_raw=d.get("bank_category_raw"),
            user_rules=user_rules,
            user_labels=user_labels,
        )
        new_cat = sugg["bucket"]
        new_label = sugg["label"]
        patch = {}
        if new_cat != d.get("category"):
            patch["category"] = new_cat
        if new_label != d.get("label"):
            patch["label"] = new_label
        if not d.get("desc_norm"):
            patch["desc_norm"] = _norm_desc(desc)
        if patch:
            await db.transactions.update_one(
                {"id": d["id"], "user_id": user["user_id"]},
                {"$set": patch},
            )
            if "category" in patch or "label" in patch:
                updated += 1
    return {"async": False, "updated": updated, "scanned": len(rows)}


# -------- Transactions --------
@api.get("/transactions")
async def list_transactions(
    user=Depends(get_user),
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(500, le=2000),
):
    q = {"user_id": user["user_id"]}
    if category and category in CATEGORIES:
        q["category"] = category
    cursor = db.transactions.find(q, {"_id": 0}).sort("date", -1).limit(limit)
    items = []
    for doc in await cursor.to_list(length=limit):
        pub = _txn_to_public(doc)
        if search:
            if search.lower() not in (pub["description"] or "").lower():
                continue
        items.append(pub)
    return {"items": items, "count": len(items)}


# -------- Manual transaction creation (from receipt scan or free entry) --------
class TxnCreate(BaseModel):
    date: str  # ISO YYYY-MM-DD
    description: str
    amount: float
    label: Optional[str] = None
    category: Optional[str] = None
    comment: Optional[str] = None


@api.post("/transactions")
async def create_transaction(body: TxnCreate, user=Depends(get_user)):
    desc = (body.description or "").strip()
    if not desc:
        raise HTTPException(400, "Description required")
    date_iso = _parse_date(body.date)
    if not date_iso:
        raise HTTPException(400, "Invalid date")
    label_name = (body.label or "").strip() or None
    bucket = body.category
    if label_name:
        lbl = await db.user_labels.find_one(
            {"user_id": user["user_id"], "name": re.compile(f"^{re.escape(label_name)}$", re.IGNORECASE)},
            {"_id": 0},
        )
        if not lbl:
            raise HTTPException(400, f"Unknown label: {label_name}")
        label_name = lbl["name"]
        if not bucket:
            bucket = lbl["bucket"]
    if not bucket:
        # No label → derive bucket via suggest_label
        await labels_module.ensure_seeded(user["user_id"])
        user_labels = await db.user_labels.find(
            {"user_id": user["user_id"]}, {"_id": 0}
        ).to_list(length=500)
        sugg = await labels_module.suggest_label(
            user_id=user["user_id"],
            description=desc,
            amount=body.amount,
            user_rules=[],
            user_labels=user_labels,
        )
        bucket = sugg["bucket"]
        if not label_name:
            label_name = sugg["label"]
    if bucket not in CATEGORIES:
        bucket = "uncategorized"
    fp = _fingerprint(user["user_id"], date_iso, desc, body.amount)
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "date": date_iso,
        "fingerprint": fp,
        "description_enc": encrypt_str(desc),
        "desc_norm": _norm_desc(desc),
        "amount_enc": encrypt_float(body.amount),
        "category": bucket,
        "label": label_name,
        "mcc": None,
        "bank_category_raw": None,
        "comment_enc": encrypt_str(body.comment) if body.comment else None,
        "receipt_id": None,
        "source_file": "manual",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.transactions.insert_one(doc)
    return _txn_to_public(doc)


@api.patch("/transactions/{txn_id}")
async def update_txn(txn_id: str, body: TxnUpdate, user=Depends(get_user)):
    update = {}
    if body.category is not None:
        if body.category not in CATEGORIES:
            raise HTTPException(400, "Invalid category")
        update["category"] = body.category
    if body.label is not None:
        label_name = body.label.strip()
        if label_name == "":
            update["label"] = None
        else:
            lbl = await db.user_labels.find_one(
                {"user_id": user["user_id"], "name": re.compile(f"^{re.escape(label_name)}$", re.IGNORECASE)},
                {"_id": 0},
            )
            if not lbl:
                raise HTTPException(400, f"Unknown label: {label_name}. Create it first in /labels.")
            update["label"] = lbl["name"]
            # Sync bucket from label unless user explicitly set category in same request
            if body.category is None:
                update["category"] = lbl["bucket"]
    if body.comment is not None:
        update["comment_enc"] = encrypt_str(body.comment) if body.comment else None
    if not update:
        return {"ok": True}
    res = await db.transactions.update_one(
        {"id": txn_id, "user_id": user["user_id"]},
        {"$set": update},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Transaction not found")
    doc = await db.transactions.find_one({"id": txn_id, "user_id": user["user_id"]}, {"_id": 0})
    return _txn_to_public(doc)


@api.delete("/transactions/{txn_id}")
async def delete_txn(txn_id: str, user=Depends(get_user)):
    res = await db.transactions.delete_one({"id": txn_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@api.delete("/transactions")
async def clear_all(user=Depends(get_user)):
    res = await db.transactions.delete_many({"user_id": user["user_id"]})
    return {"deleted": res.deleted_count}


# -------- Bulk operations --------
class BulkAction(BaseModel):
    ids: List[str]
    action: str  # "categorize" | "delete" | "label"
    category: Optional[str] = None
    label: Optional[str] = None


@api.post("/transactions/bulk")
async def bulk_transactions(body: BulkAction, user=Depends(get_user)):
    if not body.ids:
        raise HTTPException(400, "No ids provided")
    if body.action == "categorize":
        if body.category not in CATEGORIES:
            raise HTTPException(400, "Invalid category")
        res = await db.transactions.update_many(
            {"id": {"$in": body.ids}, "user_id": user["user_id"]},
            {"$set": {"category": body.category}},
        )
        return {
            "matched": res.matched_count,
            "updated": res.modified_count,
            "action": "categorize",
            "category": body.category,
        }
    if body.action == "label":
        if not body.label:
            raise HTTPException(400, "label required")
        if body.label.strip().lower() == "__clear__":
            res = await db.transactions.update_many(
                {"id": {"$in": body.ids}, "user_id": user["user_id"]},
                {"$set": {"label": None}},
            )
            return {"matched": res.matched_count, "updated": res.modified_count, "action": "label", "label": None}
        lbl = await db.user_labels.find_one(
            {"user_id": user["user_id"], "name": re.compile(f"^{re.escape(body.label.strip())}$", re.IGNORECASE)},
            {"_id": 0},
        )
        if not lbl:
            raise HTTPException(400, f"Unknown label: {body.label}")
        res = await db.transactions.update_many(
            {"id": {"$in": body.ids}, "user_id": user["user_id"]},
            {"$set": {"label": lbl["name"], "category": lbl["bucket"]}},
        )
        return {
            "matched": res.matched_count,
            "updated": res.modified_count,
            "action": "label",
            "label": lbl["name"],
            "bucket": lbl["bucket"],
        }
    if body.action == "delete":
        res = await db.transactions.delete_many(
            {"id": {"$in": body.ids}, "user_id": user["user_id"]}
        )
        return {"deleted": res.deleted_count, "action": "delete"}
    raise HTTPException(400, "Unknown action")


# -------- Receipts --------
ALLOWED_MIME = {"image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"}


@api.post("/transactions/{txn_id}/receipt")
async def upload_receipt(txn_id: str, file: UploadFile = File(...), user=Depends(get_user)):
    txn = await db.transactions.find_one({"id": txn_id, "user_id": user["user_id"]}, {"_id": 0})
    if not txn:
        raise HTTPException(404, "Transaction not found")
    ctype = file.content_type or "application/octet-stream"
    if ctype not in ALLOWED_MIME:
        raise HTTPException(400, f"Unsupported file type: {ctype}")
    data = await file.read()
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(400, "File too large (max 8MB)")

    ext = (file.filename.split(".")[-1] if "." in file.filename else "bin").lower()
    receipt_id = str(uuid.uuid4())
    path = f"{APP_NAME}/receipts/{user['user_id']}/{receipt_id}.{ext}"
    try:
        result = put_object(path, data, ctype)
    except Exception as e:
        logger.error(f"Receipt upload failed: {e}")
        raise HTTPException(502, "Storage upload failed")

    await db.receipts.insert_one({
        "id": receipt_id,
        "user_id": user["user_id"],
        "txn_id": txn_id,
        "storage_path": result["path"],
        "original_filename": file.filename,
        "content_type": ctype,
        "size": result.get("size", len(data)),
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    await db.transactions.update_one(
        {"id": txn_id, "user_id": user["user_id"]},
        {"$set": {"receipt_id": receipt_id}},
    )
    return {"receipt_id": receipt_id}


@api.get("/receipts/{receipt_id}/download")
async def download_receipt(receipt_id: str, request: Request, auth: Optional[str] = Query(None)):
    # Manual auth: support both Bearer header and ?auth= for <img> tags
    authz = request.headers.get("authorization") or (f"Bearer {auth}" if auth else None)
    user = await auth_module.current_user(
        authorization=authz,
        session_token=request.cookies.get("session_token"),
    )
    rec = await db.receipts.find_one(
        {"id": receipt_id, "user_id": user["user_id"], "is_deleted": False},
        {"_id": 0},
    )
    if not rec:
        raise HTTPException(404, "Receipt not found")
    try:
        data, ctype = get_object(rec["storage_path"])
    except Exception as e:
        logger.error(f"Receipt download failed: {e}")
        raise HTTPException(502, "Storage download failed")
    return StreamingResponse(io.BytesIO(data), media_type=rec.get("content_type", ctype))


@api.delete("/receipts/{receipt_id}")
async def delete_receipt(receipt_id: str, user=Depends(get_user)):
    rec = await db.receipts.find_one({"id": receipt_id, "user_id": user["user_id"]}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Not found")
    await db.receipts.update_one({"id": receipt_id}, {"$set": {"is_deleted": True}})
    await db.transactions.update_one(
        {"id": rec["txn_id"], "user_id": user["user_id"]},
        {"$set": {"receipt_id": None}},
    )
    return {"ok": True}


# -------- P&L Summary --------
@api.get("/pl")
async def pl_summary(
    user=Depends(get_user),
    month: Optional[str] = Query(None),
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
):
    """
    Returns P&L summary. Filter via:
      - month=YYYY-MM    (single month, legacy)
      - from=YYYY-MM-DD &/ to=YYYY-MM-DD  (range)
    """
    q = {"user_id": user["user_id"]}
    if month:
        q["date"] = {"$regex": f"^{month}"}
    elif from_ or to:
        rng = {}
        if from_:
            rng["$gte"] = from_
        if to:
            rng["$lte"] = to
        q["date"] = rng
    cursor = db.transactions.find(q, {"_id": 0})
    rows = await cursor.to_list(length=10000)

    totals = {c: 0.0 for c in CATEGORIES}
    monthly: dict[str, dict] = {}
    count = 0
    EXPENSE = {"essentials", "lifestyle", "debt_service", "taxes", "business"}
    for doc in rows:
        amt = decrypt_float(doc.get("amount_enc")) or 0.0
        cat = doc.get("category", "uncategorized")
        absv = abs(amt)
        if cat in totals:
            totals[cat] += absv
        else:
            totals["uncategorized"] += absv

        ym = (doc.get("date") or "")[:7]
        if ym:
            m = monthly.setdefault(ym, {c: 0.0 for c in CATEGORIES})
            if cat in m:
                m[cat] += absv
            else:
                m["uncategorized"] += absv
        count += 1

    def _net(t):
        return t["income"] - sum(t.get(k, 0) for k in EXPENSE)

    net = _net(totals)
    monthly_sorted = [{"month": k, **v, "net": _net(v)} for k, v in sorted(monthly.items())]
    return {
        "totals": totals,
        "net_income": net,
        "savings_rate": (net / totals["income"]) if totals["income"] > 0 else 0,
        "monthly": monthly_sorted,
        "transaction_count": count,
    }


# -------- Mount routers + middleware --------
app.include_router(auth_module.router)
app.include_router(subscription_module.router)
app.include_router(exports_module.router)
app.include_router(rules_module.router)
app.include_router(contacts_module.router)
app.include_router(email_module.router)
app.include_router(reports_module.router)
app.include_router(spending_module.router)
app.include_router(shares_module.mgmt_router)
app.include_router(shares_module.public_router)
app.include_router(preferences_module.router)
app.include_router(labels_module.router)
app.include_router(budgets_module.router)
app.include_router(recurring_module.router)
app.include_router(jobs_module.router)
app.include_router(insights_module.router)
app.include_router(receipt_scanner_module.router)
app.include_router(password_reset_module.router)
app.include_router(telemetry_module.router)
app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    try:
        init_storage()
        logger.info("Object storage initialized")
    except Exception as e:
        logger.warning(f"Object storage init failed: {e}")
    # Indices
    await db.transactions.create_index([("user_id", 1), ("date", -1)])
    await db.transactions.create_index([("user_id", 1), ("category", 1)])
    await db.transactions.create_index([("user_id", 1), ("label", 1)])
    await db.transactions.create_index([("user_id", 1), ("desc_norm", 1)])
    await db.transactions.create_index([("user_id", 1), ("fingerprint", 1)])
    await db.users.create_index("email", unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    await db.category_rules.create_index([("user_id", 1), ("priority", 1)])
    await db.user_labels.create_index([("user_id", 1), ("name", 1)], unique=True)
    await db.budgets.create_index([("user_id", 1), ("scope_type", 1), ("scope_value", 1)], unique=True)
    await db.payment_transactions.create_index("session_id", unique=True)
    await db.subscriptions.create_index("user_id", unique=True)
    await db.contacts.create_index([("user_id", 1), ("email", 1)], unique=True)
    await db.email_log.create_index([("user_id", 1), ("sent_at", -1)])
    await db.report_schedules.create_index([("user_id", 1), ("day_of_month", 1)])
    await db.shares.create_index("token", unique=True)
    await db.shares.create_index([("user_id", 1), ("created_at", -1)])
    await db.share_extensions.create_index([("share_id", 1), ("status", 1)])
    # Auth support collections
    await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await db.password_reset_tokens.create_index("token", unique=True)
    # Telemetry: 30-day retention
    await db.telemetry_errors.create_index("ts", expireAfterSeconds=60 * 60 * 24 * 30)
    # Run idempotent data migrations
    try:
        import migrations as migrations_module
        await migrations_module.run_all(db)
    except Exception as e:
        logger.warning(f"Migrations failed: {e}")
    # Start daily report scheduler
    try:
        reports_module.start_scheduler()
    except Exception as e:
        logger.warning(f"Scheduler start failed: {e}")


@app.on_event("shutdown")
async def shutdown():
    client.close()


@api.get("/")
async def root():
    return {"app": "Smeagy Ledger", "ok": True}
