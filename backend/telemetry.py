"""
Self-hosted telemetry: structured JSON logs + a client-error sink.

- Configures the root logger to emit JSON lines (one per event) so downstream
  log-aggregators (supervisor tail, Kubernetes log agents, ELK) can parse
  everything without regex.

- POST /api/telemetry/error  { message, stack?, url?, meta? }
    Anonymous accepted (unauth users can still ship errors from Login page).
    Rate-limited to 30 events / IP / minute to prevent floods.
    Stored in `telemetry_errors` collection with a 30-day TTL index.
"""
import json
import logging
import sys
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Request, Header
from pydantic import BaseModel, constr

from rate_limit import RateLimit

router = APIRouter(prefix="/api/telemetry")
_db = None


def attach_db(db):
    global _db
    _db = db


# ---- JSON log formatter -------------------------------------------------
class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        # Include exception info if present
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        # Include extra fields (record.__dict__ keys not on LogRecord defaults)
        extras = {
            k: v for k, v in record.__dict__.items()
            if k not in ("args", "asctime", "created", "exc_info", "exc_text", "filename",
                         "funcName", "levelname", "levelno", "lineno", "message", "module",
                         "msecs", "msg", "name", "pathname", "process", "processName",
                         "relativeCreated", "stack_info", "thread", "threadName", "taskName")
        }
        if extras:
            try:
                json.dumps(extras)  # ensure serializable
                payload["extra"] = extras
            except (TypeError, ValueError):
                payload["extra"] = {k: str(v) for k, v in extras.items()}
        return json.dumps(payload, ensure_ascii=False)


def configure_json_logging() -> None:
    """Idempotently re-configure the root logger to emit JSON."""
    root = logging.getLogger()
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    # Replace existing handlers so we don't double-log
    for h in list(root.handlers):
        root.removeHandler(h)
    root.addHandler(handler)
    if root.level == logging.NOTSET or root.level > logging.INFO:
        root.setLevel(logging.INFO)


# ---- Client-error endpoint ----------------------------------------------
class ErrorIn(BaseModel):
    message: constr(min_length=1, max_length=2000)
    stack: Optional[constr(max_length=10000)] = None
    url: Optional[constr(max_length=1000)] = None
    meta: Optional[dict[str, Any]] = None


@router.post("/error")
async def report_error(body: ErrorIn, request: Request, authorization: Optional[str] = Header(None)):
    # Rate limit per IP
    ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "unknown").split(",")[0].strip()
    RateLimit.check("telemetry:ip", ip, 30, 60)

    user_id = None
    if authorization and authorization.startswith("Bearer "):
        # Cheap best-effort: don't validate token here — we just want a correlation hint
        try:
            from auth import _decode_jwt  # type: ignore
            user_id = _decode_jwt(authorization.split(" ", 1)[1])
        except Exception:
            user_id = None

    doc = {
        "ts": datetime.now(timezone.utc),
        "ip": ip,
        "ua": request.headers.get("user-agent", "")[:400],
        "user_id": user_id,
        "message": body.message,
        "stack": body.stack,
        "url": body.url,
        "meta": body.meta,
    }
    await _db.telemetry_errors.insert_one(doc)

    logging.getLogger("telemetry").warning(
        "client_error",
        extra={"telemetry_message": body.message[:200], "telemetry_url": body.url, "user_id": user_id},
    )
    return {"ok": True}
