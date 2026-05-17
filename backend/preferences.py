"""
User preferences (theme + accessibility) — stored on user document.
Endpoints: GET /api/preferences, PATCH /api/preferences
"""
from typing import Optional
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/preferences")
_db = None


def attach_db(db):
    global _db
    _db = db


THEMES = {"light", "dark", "system"}
FONTS = {"default", "dyslexic"}
PALETTES = {"default", "colorblind"}  # deuteranopia/protanopia-safe
TEXT_SIZES = {"small", "normal", "large", "xlarge"}
LEDGER_DENSITIES = {"compact", "comfortable", "relaxed"}
DIGEST_FREQUENCIES = {"off", "weekly", "monthly"}


class PrefsIn(BaseModel):
    theme: Optional[str] = None
    font: Optional[str] = None
    palette: Optional[str] = None
    text_size: Optional[str] = None
    ledger_density: Optional[str] = None
    high_contrast: Optional[bool] = None
    reduced_motion: Optional[bool] = None
    underline_links: Optional[bool] = None
    budget_alert_emails: Optional[bool] = None
    digest_frequency: Optional[str] = None
    name: Optional[str] = None  # profile name update


DEFAULTS = {
    "theme": "light",
    "font": "default",
    "palette": "default",
    "text_size": "normal",
    "ledger_density": "comfortable",
    "high_contrast": False,
    "reduced_motion": False,
    "underline_links": False,
    "budget_alert_emails": True,
    "digest_frequency": "weekly",
}


async def _user(request: Request) -> dict:
    from auth import current_user
    return await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )


@router.get("")
async def get_prefs(request: Request):
    user = await _user(request)
    doc = await _db.users.find_one(
        {"user_id": user["user_id"]}, {"_id": 0, "preferences": 1, "name": 1, "email": 1, "picture": 1}
    )
    prefs = {**DEFAULTS, **((doc or {}).get("preferences") or {})}
    return {
        "preferences": prefs,
        "profile": {
            "email": (doc or {}).get("email"),
            "name": (doc or {}).get("name"),
            "picture": (doc or {}).get("picture"),
        },
    }


@router.patch("")
async def update_prefs(body: PrefsIn, request: Request):
    user = await _user(request)
    update_set = {}
    prefs_update = {}

    if body.theme is not None:
        if body.theme not in THEMES:
            raise HTTPException(400, f"theme must be one of {THEMES}")
        prefs_update["theme"] = body.theme
    if body.font is not None:
        if body.font not in FONTS:
            raise HTTPException(400, f"font must be one of {FONTS}")
        prefs_update["font"] = body.font
    if body.palette is not None:
        if body.palette not in PALETTES:
            raise HTTPException(400, f"palette must be one of {PALETTES}")
        prefs_update["palette"] = body.palette
    if body.text_size is not None:
        if body.text_size not in TEXT_SIZES:
            raise HTTPException(400, f"text_size must be one of {TEXT_SIZES}")
        prefs_update["text_size"] = body.text_size
    if body.ledger_density is not None:
        if body.ledger_density not in LEDGER_DENSITIES:
            raise HTTPException(400, f"ledger_density must be one of {LEDGER_DENSITIES}")
        prefs_update["ledger_density"] = body.ledger_density
    if body.high_contrast is not None:
        prefs_update["high_contrast"] = bool(body.high_contrast)
    if body.reduced_motion is not None:
        prefs_update["reduced_motion"] = bool(body.reduced_motion)
    if body.underline_links is not None:
        prefs_update["underline_links"] = bool(body.underline_links)
    if body.budget_alert_emails is not None:
        prefs_update["budget_alert_emails"] = bool(body.budget_alert_emails)
    if body.digest_frequency is not None:
        if body.digest_frequency not in DIGEST_FREQUENCIES:
            raise HTTPException(400, f"digest_frequency must be one of {DIGEST_FREQUENCIES}")
        prefs_update["digest_frequency"] = body.digest_frequency

    if body.name is not None:
        name = body.name.strip()[:80]  # cap length
        if name:
            update_set["name"] = name

    # Merge prefs onto existing doc
    if prefs_update:
        # Fetch existing prefs
        cur = await _db.users.find_one(
            {"user_id": user["user_id"]}, {"_id": 0, "preferences": 1}
        )
        existing = (cur or {}).get("preferences") or {}
        merged = {**DEFAULTS, **existing, **prefs_update}
        update_set["preferences"] = merged

    if update_set:
        await _db.users.update_one(
            {"user_id": user["user_id"]},
            {"$set": update_set},
        )
    return await get_prefs(request)
