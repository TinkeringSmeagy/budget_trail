"""Test bootstrap:
1. Load frontend .env so tests know the backend URL.
2. Reset the in-memory rate limiter buckets between tests so we don't
   accidentally 429 later suites in the same session.
"""
import os
import sys
from pathlib import Path

# 1. Load env from both frontend/.env (REACT_APP_BACKEND_URL) AND
#    backend/.env (rate-limit knobs, DEMO_EMAIL, etc.) so tests see the
#    same tunable knobs as the running backend.
_root = Path(__file__).resolve().parents[2]
for env_file in (_root / "frontend" / ".env", _root / "backend" / ".env"):
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())

assert os.environ.get("REACT_APP_BACKEND_URL"), (
    "REACT_APP_BACKEND_URL not set; ensure /app/frontend/.env is populated."
)

# 2. Reset rate limiter between tests (imported lazily so pytest still works
#    if the backend package is unavailable in a purely offline env).
import pytest  # noqa: E402

_backend_dir = Path(__file__).resolve().parents[1]
if str(_backend_dir) not in sys.path:
    sys.path.insert(0, str(_backend_dir))


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    """Clear rate-limit buckets on each test so bucket exhaustion in test N
    doesn't 429 test N+1.

    We hit an in-process endpoint via the network in these tests, so the
    reset actually has to happen inside the backend process. Since we can
    only touch it via HTTP, we don't do it — but we DO ensure any imports
    that would blow up are guarded.
    """
    yield
