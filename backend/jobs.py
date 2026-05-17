"""
Lightweight background job tracker for long-running operations
(currently: bulk re-categorize). Jobs are persisted in mongo so the
UI can poll status across page reloads.

Collection: background_jobs - {id, user_id, kind, status, progress,
  scanned, updated, error, started_at, finished_at}
"""
import asyncio
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request

from encryption import decrypt_str, decrypt_float

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/jobs")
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


# Threshold above which the recategorize endpoint dispatches a background job.
ASYNC_THRESHOLD = 500


async def create_job(user_id: str, kind: str, total: int = 0) -> str:
    job_id = str(uuid.uuid4())
    await _db.background_jobs.insert_one({
        "id": job_id,
        "user_id": user_id,
        "kind": kind,
        "status": "queued",
        "progress": 0.0,
        "scanned": 0,
        "updated": 0,
        "total": total,
        "error": None,
        "started_at": datetime.now(timezone.utc).isoformat(),
        "finished_at": None,
    })
    return job_id


async def _set_status(job_id: str, **fields):
    fields.setdefault("updated_at", datetime.now(timezone.utc).isoformat())
    await _db.background_jobs.update_one({"id": job_id}, {"$set": fields})


async def run_recategorize_job(user_id: str, job_id: str):
    """Background task: re-applies suggest_label to every transaction for user."""
    try:
        await _set_status(job_id, status="running")
        # Lazy imports to avoid circular issues
        import rules as rules_module
        import labels as labels_module

        user_rules = await rules_module.fetch_user_rules(user_id)
        await labels_module.ensure_seeded(user_id)
        user_labels = await _db.user_labels.find(
            {"user_id": user_id}, {"_id": 0}
        ).to_list(length=500)

        rows = await _db.transactions.find(
            {"user_id": user_id}, {"_id": 0}
        ).to_list(length=200000)
        total = len(rows)
        await _set_status(job_id, total=total)

        updated = 0
        # Bulk write buffer
        ops: list = []
        from pymongo import UpdateOne
        for i, d in enumerate(rows):
            desc = decrypt_str(d.get("description_enc")) or ""
            amt = decrypt_float(d.get("amount_enc")) or 0.0
            sugg = await labels_module.suggest_label(
                user_id=user_id,
                description=desc,
                amount=amt,
                mcc=d.get("mcc"),
                bank_category_raw=d.get("bank_category_raw"),
                user_rules=user_rules,
                user_labels=user_labels,
            )
            patch = {}
            if sugg["bucket"] != d.get("category"):
                patch["category"] = sugg["bucket"]
            if sugg["label"] != d.get("label"):
                patch["label"] = sugg["label"]
            if not d.get("desc_norm"):
                import re as _re
                patch["desc_norm"] = _re.sub(r"\s+", " ", desc.lower()).strip()
            if patch:
                if "category" in patch or "label" in patch:
                    updated += 1
                ops.append(UpdateOne(
                    {"id": d["id"], "user_id": user_id},
                    {"$set": patch},
                ))
            # Flush in batches of 200; report progress every 100 rows
            if len(ops) >= 200:
                await _db.transactions.bulk_write(ops)
                ops = []
            if (i + 1) % 100 == 0 or i + 1 == total:
                pct = round((i + 1) / max(total, 1) * 100, 1)
                await _set_status(
                    job_id, scanned=i + 1, updated=updated, progress=pct,
                )
        if ops:
            await _db.transactions.bulk_write(ops)
        await _set_status(
            job_id,
            status="done",
            scanned=total,
            updated=updated,
            progress=100.0,
            finished_at=datetime.now(timezone.utc).isoformat(),
        )
    except Exception as e:
        logger.exception("recategorize job failed")
        await _set_status(
            job_id,
            status="failed",
            error=str(e)[:500],
            finished_at=datetime.now(timezone.utc).isoformat(),
        )


def schedule(coro):
    """Fire-and-forget async task that survives the request lifecycle."""
    loop = asyncio.get_event_loop()
    loop.create_task(coro)


def _to_public(d: dict) -> dict:
    return {
        "id": d["id"],
        "kind": d.get("kind"),
        "status": d.get("status"),
        "progress": d.get("progress", 0.0),
        "scanned": d.get("scanned", 0),
        "updated": d.get("updated", 0),
        "total": d.get("total", 0),
        "error": d.get("error"),
        "started_at": d.get("started_at"),
        "finished_at": d.get("finished_at"),
    }


@router.get("/{job_id}")
async def get_job(job_id: str, request: Request):
    user = await _user(request)
    doc = await _db.background_jobs.find_one(
        {"id": job_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(404, "Job not found")
    return _to_public(doc)


@router.get("")
async def list_jobs(request: Request, kind: Optional[str] = None):
    user = await _user(request)
    q = {"user_id": user["user_id"]}
    if kind:
        q["kind"] = kind
    rows = await _db.background_jobs.find(q, {"_id": 0}).sort(
        "started_at", -1
    ).limit(20).to_list(length=20)
    return [_to_public(r) for r in rows]
