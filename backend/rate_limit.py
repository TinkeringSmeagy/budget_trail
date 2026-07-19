"""
Lightweight in-memory sliding-window rate limiter for FastAPI.

Design goals:
- No new dependencies (SlowAPI, Redis) — sufficient for alpha with a single worker
- Per-key window with configurable limit + window seconds
- Automatic cleanup on each hit (bounded memory)
- Trust `X-Forwarded-For` (Kubernetes ingress adds it) with fallback to `request.client.host`

Usage as a FastAPI dependency:

    from rate_limit import RateLimit

    @router.post("/login", dependencies=[Depends(RateLimit("login", 10, 900, key="ip"))])
    async def login(...): ...

    # Email-scoped bucket (pass a body-derived key)
    class ForgotIn(BaseModel):
        email: EmailStr

    @router.post("/forgot-password")
    async def forgot(body: ForgotIn, request: Request):
        RateLimit.check("pwreset", body.email.lower(), 3, 3600)
        ...
"""
import time
import threading
from collections import deque
from typing import Optional

from fastapi import HTTPException, Request

_lock = threading.Lock()
_buckets: dict[str, deque] = {}


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _hit(bucket: str, limit: int, window_seconds: int) -> None:
    now = time.time()
    cutoff = now - window_seconds
    with _lock:
        q = _buckets.setdefault(bucket, deque())
        # Drop expired hits (older than the window)
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= limit:
            retry = int(q[0] + window_seconds - now) + 1
            raise HTTPException(
                status_code=429,
                detail=f"Too many requests. Try again in {retry}s.",
                headers={"Retry-After": str(retry)},
            )
        q.append(now)


class RateLimit:
    """FastAPI dependency factory.

    Args:
        name: bucket namespace (e.g. 'login', 'register')
        limit: max hits per window
        window_seconds: rolling window length
        key: 'ip' (default) — key by client IP
    """

    def __init__(self, name: str, limit: int, window_seconds: int, key: str = "ip"):
        self.name = name
        self.limit = limit
        self.window_seconds = window_seconds
        self.key = key

    def __call__(self, request: Request) -> None:
        ident = _client_ip(request) if self.key == "ip" else "global"
        _hit(f"{self.name}:{self.key}:{ident}", self.limit, self.window_seconds)

    @staticmethod
    def check(bucket_name: str, ident: str, limit: int, window_seconds: int) -> None:
        """Manual check for buckets keyed by request-body values (e.g. email)."""
        _hit(f"{bucket_name}:{ident}", limit, window_seconds)


def reset_all() -> None:
    """Test helper — clear all counters."""
    with _lock:
        _buckets.clear()
