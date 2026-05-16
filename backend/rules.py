"""
User-defined categorization rules.
Collection: category_rules - {id, user_id, pattern, category (bucket), label, priority, created_at}

A rule may target a fine-grained label OR a coarse bucket. If both are set, label wins
(and its bucket overrides). If only bucket is set, no label is applied.
"""
import uuid
import re
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from categorize import CATEGORIES

router = APIRouter(prefix="/api/rules")
_db = None


def attach_db(db):
    global _db
    _db = db


class RuleIn(BaseModel):
    pattern: str
    category: Optional[str] = None  # bucket
    label: Optional[str] = None     # fine-grained label name
    priority: int = 100


class RuleOut(BaseModel):
    id: str
    pattern: str
    category: Optional[str] = None
    label: Optional[str] = None
    priority: int
    created_at: str


async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


def _to_out(r: dict) -> RuleOut:
    return RuleOut(
        id=r["id"],
        pattern=r["pattern"],
        category=r.get("category"),
        label=r.get("label"),
        priority=r.get("priority", 100),
        created_at=r["created_at"],
    )


@router.get("", response_model=List[RuleOut])
async def list_rules(request: Request):
    user = await _user(request)
    rows = await _db.category_rules.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort([("priority", 1), ("created_at", 1)]).to_list(length=1000)
    return [_to_out(r) for r in rows]


@router.post("", response_model=RuleOut)
async def create_rule(body: RuleIn, request: Request):
    user = await _user(request)
    pat = body.pattern.strip()
    if not pat:
        raise HTTPException(400, "Pattern required")
    if body.category is None and body.label is None:
        raise HTTPException(400, "Provide a label or a category bucket")
    if body.category is not None and body.category not in CATEGORIES:
        raise HTTPException(400, "Invalid category bucket")
    label_clean: Optional[str] = None
    bucket: Optional[str] = body.category
    if body.label:
        lbl = await _db.user_labels.find_one(
            {"user_id": user["user_id"], "name": re.compile(f"^{re.escape(body.label.strip())}$", re.IGNORECASE)},
            {"_id": 0},
        )
        if not lbl:
            raise HTTPException(400, f"Unknown label: {body.label}")
        label_clean = lbl["name"]
        bucket = lbl["bucket"]  # label wins
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "pattern": pat,
        "category": bucket,
        "label": label_clean,
        "priority": body.priority,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await _db.category_rules.insert_one(doc)
    return _to_out(doc)


@router.delete("/{rule_id}")
async def delete_rule(rule_id: str, request: Request):
    user = await _user(request)
    res = await _db.category_rules.delete_one({"id": rule_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


async def fetch_user_rules(user_id: str) -> list[dict]:
    rows = await _db.category_rules.find(
        {"user_id": user_id}, {"_id": 0, "pattern": 1, "category": 1, "label": 1, "priority": 1}
    ).sort([("priority", 1)]).to_list(length=1000)
    return rows
