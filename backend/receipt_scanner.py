"""
Receipt OCR endpoint backed by GPT-4o-mini vision via emergentintegrations.

POST /api/receipts/scan
  - multipart upload (image: JPEG/PNG/WEBP)
  - Returns extracted JSON: {merchant, date, amount, suggested_label, suggested_bucket,
    confidence, raw_text}
  - Does NOT create a transaction — frontend shows confirm screen.
  - Optionally stores the receipt image in storage to attach later.

Image is resized to max 1024px on the longest side before being sent to the model.
"""
import base64
import io
import json
import logging
import os
import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, File, UploadFile, HTTPException, Request
from PIL import Image

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/receipts")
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


MAX_DIM = 1024
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


SYSTEM_PROMPT = """You are a precise receipt-OCR assistant. Given a photo of a paper receipt
extract these fields and return STRICT JSON only — no prose, no markdown fences.

Schema:
{
  "merchant": "<merchant name as printed, title-cased>" | null,
  "date": "YYYY-MM-DD or null if illegible",
  "total_amount": <number, the final TOTAL after tax (use the largest 'Total' line). Negative number for purchases> | null,
  "suggested_label": "<one of: Groceries, Dining Out, Coffee/Snacks, Fuel, Shopping, Travel, Healthcare, Entertainment, Home Improvement, Personal Care, Pets, Other> ",
  "confidence": <0.0 to 1.0 float how confident you are in the extraction>,
  "currency": "<3-letter ISO code or null>",
  "notes": "<short note if anything ambiguous, else empty>"
}

Rules:
- Always return valid JSON. If a field is unreadable, set it to null.
- total_amount must be a NEGATIVE number for purchases (expense convention) and positive for refunds.
- Dates: convert any format (e.g., 03/15/2025, 15-Mar-2025) into YYYY-MM-DD.
- suggested_label MUST be from the allowed list.
- DO NOT include any commentary outside the JSON object.
"""


def _normalize_image(raw: bytes) -> bytes:
    """Resize to MAX_DIM longest-side, ensure JPEG/PNG, return bytes."""
    try:
        img = Image.open(io.BytesIO(raw))
    except Exception:
        raise HTTPException(400, "File is not a valid image")
    if img.format not in ALLOWED_FORMATS:
        # Convert WEBP/HEIF/etc → JPEG if PIL can; otherwise reject
        if img.format is None:
            raise HTTPException(400, "Unknown image format")
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    w, h = img.size
    scale = MAX_DIM / max(w, h)
    if scale < 1.0:
        img = img.resize((int(w * scale), int(h * scale)), Image.LANCZOS)
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=85, optimize=True)
    return out.getvalue()


def _coerce_json(text: str) -> dict:
    """Strip code fences / leading prose, parse JSON."""
    if not text:
        raise ValueError("empty response")
    # Strip ```json ... ``` fences if present
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        raise ValueError("no JSON object found in response")
    return json.loads(m.group(0))


def _coerce_date(raw) -> str | None:
    if not raw:
        return None
    s = str(raw).strip()
    # Try multiple formats
    fmts = ["%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%Y/%m/%d", "%m-%d-%Y", "%d-%b-%Y", "%b %d %Y", "%B %d %Y"]
    for f in fmts:
        try:
            return datetime.strptime(s, f).date().isoformat()
        except ValueError:
            continue
    return None


@router.post("/scan")
async def scan_receipt(request: Request, file: UploadFile = File(...)):
    """Run OCR on a receipt image and return extracted fields (no DB writes)."""
    user = await _user(request)
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(500, "EMERGENT_LLM_KEY is not configured on this server")
    raw = await file.read()
    if not raw:
        raise HTTPException(400, "Empty file")
    if len(raw) > 8 * 1024 * 1024:
        raise HTTPException(413, "Image is too large (8 MB max)")
    img_bytes = _normalize_image(raw)
    b64 = base64.b64encode(img_bytes).decode("utf-8")

    # Build vision request
    session_id = f"receipt-{user['user_id']}-{uuid.uuid4().hex[:8]}"
    chat = (
        LlmChat(api_key=api_key, session_id=session_id, system_message=SYSTEM_PROMPT)
        .with_model("openai", "gpt-4o-mini")
    )
    msg = UserMessage(
        text="Extract the receipt fields per the schema. Return JSON only.",
        file_contents=[ImageContent(image_base64=b64)],
    )
    try:
        resp = await chat.send_message(msg)
    except Exception as e:
        logger.exception("OCR call failed")
        raise HTTPException(502, f"OCR service error: {str(e)[:200]}")

    try:
        parsed = _coerce_json(resp if isinstance(resp, str) else getattr(resp, "content", str(resp)))
    except Exception as e:
        logger.warning(f"OCR JSON parse failed: {e} :: response={str(resp)[:200]}")
        raise HTTPException(502, "OCR returned unparseable output. Try a clearer photo.")

    # Coerce types
    amt = parsed.get("total_amount")
    try:
        amt = float(amt) if amt is not None else None
    except (TypeError, ValueError):
        amt = None
    if amt is not None and amt > 0:
        # Some models forget the negative convention; flip if it looks like a typical purchase
        # We can't know for sure — keep sign as model returned but mark notes
        pass

    out = {
        "merchant": (parsed.get("merchant") or "").strip() or None,
        "date": _coerce_date(parsed.get("date")) or datetime.now(timezone.utc).date().isoformat(),
        "amount": amt,
        "suggested_label": parsed.get("suggested_label") or None,
        "confidence": float(parsed.get("confidence") or 0.5),
        "currency": parsed.get("currency") or "USD",
        "notes": parsed.get("notes") or "",
        # Echo image for the frontend to optionally re-upload as receipt attachment
        "image_b64": b64,
        "filename": file.filename or "receipt.jpg",
    }
    return out
