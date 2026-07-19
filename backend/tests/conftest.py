"""Load frontend .env so tests know the backend URL."""
import os
from pathlib import Path

_env = Path(__file__).resolve().parents[2] / "frontend" / ".env"
if _env.exists():
    for line in _env.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())
