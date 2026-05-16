"""
User-defined categorization rules.
Collection: category_rules - {id, user_id, pattern, category, priority, created_at}
"""
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel

from categorize import CATEGORIES

router = APIRouter(prefix="/api/rules")
_db = None


def attach_db(db):
    global _db
    _db = db


class RuleIn(BaseModel):
    pattern: str
    category: str
    priority: int = 100


class RuleOut(BaseModel):
    id: str
    pattern: str
    category: str
    priority: int
    created_at: str


async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


@router.get("", response_model=List[RuleOut])
async def list_rules(request: Request):
    user = await _user(request)
    rows = await _db.category_rules.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort([("priority", 1), ("created_at", 1)]).to_list(length=1000)
    return [RuleOut(**r) for r in rows]


@router.post("", response_model=RuleOut)
async def create_rule(body: RuleIn, request: Request):
    user = await _user(request)
    if body.category not in CATEGORIES:
        raise HTTPException(400, "Invalid category")
    pat = body.pattern.strip()
    if not pat:
        raise HTTPException(400, "Pattern required")
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "pattern": pat,
        "category": body.category,
        "priority": body.priority,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await _db.category_rules.insert_one(doc)
    return RuleOut(**{k: doc[k] for k in ["id", "pattern", "category", "priority", "created_at"]})


@router.delete("/{rule_id}")
async def delete_rule(rule_id: str, request: Request):
    user = await _user(request)
    res = await _db.category_rules.delete_one({"id": rule_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


async def fetch_user_rules(user_id: str) -> list[dict]:
    rows = await _db.category_rules.find(
        {"user_id": user_id}, {"_id": 0, "pattern": 1, "category": 1, "priority": 1}
    ).sort([("priority", 1)]).to_list(length=1000)
    return rows
