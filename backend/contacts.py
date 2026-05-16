"""
Saved email contacts per user (for quick "CC accountant" selection).
"""
import uuid
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr

router = APIRouter(prefix="/api/contacts")
_db = None


def attach_db(db):
    global _db
    _db = db


class ContactIn(BaseModel):
    email: EmailStr
    name: str | None = None


class ContactOut(BaseModel):
    id: str
    email: str
    name: str | None = None
    created_at: str


async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


@router.get("", response_model=List[ContactOut])
async def list_contacts(request: Request):
    user = await _user(request)
    rows = await _db.contacts.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", 1).to_list(length=500)
    return [ContactOut(**r) for r in rows]


@router.post("", response_model=ContactOut)
async def create_contact(body: ContactIn, request: Request):
    user = await _user(request)
    email = body.email.lower()
    existing = await _db.contacts.find_one(
        {"user_id": user["user_id"], "email": email}, {"_id": 0}
    )
    if existing:
        return ContactOut(**existing)
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "email": email,
        "name": body.name,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await _db.contacts.insert_one(doc)
    return ContactOut(**{k: doc[k] for k in ["id", "email", "name", "created_at"]})


@router.delete("/{contact_id}")
async def delete_contact(contact_id: str, request: Request):
    user = await _user(request)
    res = await _db.contacts.delete_one({"id": contact_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}
