"""
Smeagy Ledger smoke tests — verifies backend is up and core endpoints exist
using the new GAAP category schema (income/essentials/lifestyle/etc.).
"""
import os
import uuid
import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE}/api"

GAAP_BUCKETS = {
    "income", "essentials", "lifestyle", "savings_investments",
    "debt_service", "taxes", "business", "transfers", "uncategorized",
}


def _register():
    email = f"pytest_{uuid.uuid4().hex[:10]}@example.com"
    pw = "TestPass123!"
    r = requests.post(f"{API}/auth/register",
                      json={"email": email, "password": pw}, timeout=15)
    assert r.status_code in (200, 201), r.text
    token = r.json().get("access_token") or r.json().get("token")
    assert token
    return {"Authorization": f"Bearer {token}"}, email


def test_auth_register_and_pl_gaap_schema():
    headers, _ = _register()

    # PL endpoint returns GAAP totals
    r = requests.get(f"{API}/pl", headers=headers, timeout=15)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "totals" in data
    for key in ("income", "essentials", "lifestyle"):
        assert key in data["totals"], f"missing bucket {key}"
    assert "net_income" in data
    assert "savings_rate" in data


def test_labels_endpoint_uses_new_buckets():
    headers, _ = _register()
    r = requests.get(f"{API}/labels", headers=headers, timeout=15)
    assert r.status_code == 200
    for lbl in r.json():
        assert lbl["bucket"] in GAAP_BUCKETS


def test_receipts_scan_endpoint_exists():
    headers, _ = _register()
    # Endpoint should exist and reject missing file with 4xx (not 404)
    r = requests.post(f"{API}/receipts/scan", headers=headers, timeout=10)
    assert r.status_code in (400, 422), f"unexpected status {r.status_code}"
