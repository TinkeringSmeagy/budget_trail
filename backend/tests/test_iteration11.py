"""
Iteration 11 regression: GAAP category migration + Receipt Scanner endpoint.
Covers:
- Auth (register/login) with fresh user (does not touch demo account).
- P&L endpoint shape (GAAP buckets).
- Labels default seeded with GAAP buckets.
- Transaction PATCH accepts only GAAP category values.
- CSV preview + import produces GAAP category values.
- Budgets accept scope_value='lifestyle' (not legacy 'discretionary').
- Rules accept category='essentials' (not legacy 'fixed_cost').
- Rules reject legacy bucket names.
- Insights, Recurring, Ledger listing still functional.
- Receipt Scanner endpoint: 4xx w/o file; 200 w/ a tiny PNG (real LLM call).
- No residual legacy bucket names in API responses.
"""
import io
import os
import uuid
import base64
import pytest
import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE}/api"

GAAP_BUCKETS = {
    "income", "essentials", "lifestyle", "savings_investments",
    "debt_service", "taxes", "business", "transfers", "uncategorized",
}
LEGACY_BUCKETS = {"revenue", "fixed_cost", "discretionary", "asset"}


# ---------- Fixtures ----------

@pytest.fixture(scope="session")
def user_headers():
    """Register a NEW throwaway user for destructive tests."""
    email = f"pytest_iter11_{uuid.uuid4().hex[:10]}@example.com"
    pw = "TestPass123!"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": pw}, timeout=15)
    assert r.status_code in (200, 201), f"register failed: {r.status_code} {r.text}"
    tok = r.json().get("access_token") or r.json().get("token")
    assert tok, f"no token in response: {r.text}"
    return {"Authorization": f"Bearer {tok}"}, email, pw


# ---------- Auth ----------

class TestAuth:
    def test_register_new_user_and_login(self):
        email = f"pytest_login_{uuid.uuid4().hex[:8]}@example.com"
        pw = "TestPass123!"
        r = requests.post(f"{API}/auth/register", json={"email": email, "password": pw}, timeout=15)
        assert r.status_code in (200, 201), r.text
        body = r.json()
        assert (body.get("access_token") or body.get("token")), "register missing token"

        r2 = requests.post(f"{API}/auth/login", json={"email": email, "password": pw}, timeout=15)
        assert r2.status_code == 200, r2.text
        tok = r2.json().get("access_token") or r2.json().get("token")
        assert tok

        # Token works on an authenticated endpoint
        r3 = requests.get(f"{API}/labels", headers={"Authorization": f"Bearer {tok}"}, timeout=15)
        assert r3.status_code == 200, r3.text


# ---------- P&L (GAAP shape) ----------

class TestPLGaap:
    def test_pl_shape_all_gaap_buckets(self, user_headers):
        headers, _, _ = user_headers
        r = requests.get(f"{API}/pl", headers=headers, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "totals" in data
        for k in GAAP_BUCKETS:
            assert k in data["totals"], f"missing bucket {k}"
        # No legacy names
        for legacy in LEGACY_BUCKETS:
            assert legacy not in data["totals"], f"legacy bucket {legacy} appeared in totals"
        for f in ("net_income", "savings_rate", "monthly", "transaction_count"):
            assert f in data, f"missing field {f}"
        assert isinstance(data["monthly"], list)
        assert isinstance(data["transaction_count"], int)


# ---------- Labels ----------

class TestLabels:
    def test_labels_default_seeded_gaap(self, user_headers):
        headers, _, _ = user_headers
        r = requests.get(f"{API}/labels", headers=headers, timeout=15)
        assert r.status_code == 200, r.text
        labels = r.json()
        assert isinstance(labels, list) and len(labels) > 0
        for lbl in labels:
            assert "bucket" in lbl, f"label missing 'bucket': {lbl}"
            assert lbl["bucket"] in GAAP_BUCKETS, f"non-GAAP bucket: {lbl['bucket']}"
            assert lbl["bucket"] not in LEGACY_BUCKETS


# ---------- Transactions: PATCH category ----------

class TestTxnCategoryPatch:
    def _create_txn(self, headers):
        r = requests.post(f"{API}/transactions", headers=headers,
                          json={"date": "2025-06-15", "description": "TEST_patch_txn", "amount": -12.34},
                          timeout=15)
        assert r.status_code in (200, 201), r.text
        return r.json()["id"]

    def test_patch_accepts_gaap_bucket(self, user_headers):
        headers, _, _ = user_headers
        tid = self._create_txn(headers)
        r = requests.patch(f"{API}/transactions/{tid}", headers=headers,
                           json={"category": "essentials"}, timeout=15)
        assert r.status_code == 200, r.text
        # Verify persisted
        rl = requests.get(f"{API}/transactions", headers=headers, timeout=15).json()
        rows = rl if isinstance(rl, list) else rl.get("items", rl.get("transactions", []))
        found = next((t for t in rows if t.get("id") == tid), None)
        assert found and found.get("category") == "essentials"

    @pytest.mark.parametrize("legacy", ["revenue", "fixed_cost", "discretionary", "asset"])
    def test_patch_rejects_legacy_bucket(self, user_headers, legacy):
        headers, _, _ = user_headers
        tid = self._create_txn(headers)
        r = requests.patch(f"{API}/transactions/{tid}", headers=headers,
                           json={"category": legacy}, timeout=15)
        assert r.status_code == 400, f"legacy {legacy} unexpectedly accepted: {r.status_code} {r.text}"


# ---------- CSV import ----------

CSV_SAMPLE = """Date,Description,Amount,Category
2025-06-01,SALARY PAYROLL ACME CO,5000.00,Deposits
2025-06-03,WHOLE FOODS MARKET,-73.10,Groceries
2025-06-04,STARBUCKS COFFEE,-5.75,Restaurants
2025-06-05,SHELL GAS STATION,-42.00,Gas
2025-06-06,ELECTRIC UTILITY CO,-120.00,Utilities
"""


class TestCSV:
    def test_csv_preview_and_import(self, user_headers):
        headers, _, _ = user_headers
        # Preview
        files = {"file": ("sample.csv", CSV_SAMPLE, "text/csv")}
        r = requests.post(f"{API}/csv/preview", headers=headers, files=files, timeout=15)
        assert r.status_code == 200, r.text
        cols = r.json()["columns"]
        assert "Date" in cols and "Description" in cols and "Amount" in cols

        # Import
        files = {"file": ("sample.csv", CSV_SAMPLE, "text/csv")}
        data = {
            "date_col": "Date", "description_col": "Description",
            "amount_col": "Amount", "bank_category_col": "Category",
        }
        r2 = requests.post(f"{API}/csv/import", headers=headers, files=files, data=data, timeout=30)
        assert r2.status_code == 200, r2.text
        imported = r2.json()["imported"]
        assert imported >= 1, r2.json()

        # Verify created txns have GAAP category values
        rl = requests.get(f"{API}/transactions", headers=headers, timeout=15).json()
        rows = rl if isinstance(rl, list) else rl.get("items", rl.get("transactions", []))
        cats = {t.get("category") for t in rows}
        assert cats, "no transactions retrieved"
        for c in cats:
            if c is None:
                continue
            assert c in GAAP_BUCKETS, f"non-GAAP category in DB: {c}"
            assert c not in LEGACY_BUCKETS


# ---------- Budgets ----------

class TestBudgets:
    def test_budget_bucket_lifestyle_accepted(self, user_headers):
        headers, _, _ = user_headers
        r = requests.post(f"{API}/budgets", headers=headers,
                          json={"scope_type": "bucket", "scope_value": "lifestyle",
                                "amount": 500.0, "alert_threshold": 0.8}, timeout=15)
        assert r.status_code in (200, 201), r.text
        assert r.json()["scope_value"] == "lifestyle"

    def test_budget_legacy_bucket_rejected(self, user_headers):
        headers, _, _ = user_headers
        r = requests.post(f"{API}/budgets", headers=headers,
                          json={"scope_type": "bucket", "scope_value": "discretionary",
                                "amount": 100.0}, timeout=15)
        assert r.status_code == 400, f"legacy 'discretionary' should be rejected, got {r.status_code} {r.text}"


# ---------- Rules ----------

class TestRules:
    def test_rule_category_essentials_accepted(self, user_headers):
        headers, _, _ = user_headers
        r = requests.post(f"{API}/rules", headers=headers,
                          json={"pattern": f"TEST_RULE_{uuid.uuid4().hex[:6]}",
                                "category": "essentials", "priority": 1}, timeout=15)
        assert r.status_code in (200, 201), r.text
        assert r.json().get("category") == "essentials"

    def test_rule_legacy_category_rejected(self, user_headers):
        headers, _, _ = user_headers
        r = requests.post(f"{API}/rules", headers=headers,
                          json={"pattern": f"TEST_RULE_{uuid.uuid4().hex[:6]}",
                                "category": "fixed_cost", "priority": 1}, timeout=15)
        assert r.status_code == 400, f"legacy category should be rejected, got {r.status_code} {r.text}"


# ---------- Receipt Scanner ----------

# 1x1 tiny PNG (fastest, though model may return no useful data — endpoint should still 200)
TINY_PNG_B64 = ("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgAAIA"
                "AAUAAeImBZsAAAAASUVORK5CYII=")


def _receipt_png_bytes():
    """Generate a slightly larger receipt-ish PNG programmatically to reduce OCR flake.
    Falls back to tiny PNG if PIL is unavailable in the test env."""
    try:
        from PIL import Image, ImageDraw
        img = Image.new("RGB", (400, 600), "white")
        d = ImageDraw.Draw(img)
        d.text((20, 20), "STARBUCKS COFFEE", fill="black")
        d.text((20, 60), "Date: 2025-06-15", fill="black")
        d.text((20, 100), "Latte      4.50", fill="black")
        d.text((20, 140), "Muffin     3.25", fill="black")
        d.text((20, 200), "TOTAL     $7.75", fill="black")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()
    except Exception:
        return base64.b64decode(TINY_PNG_B64)


class TestReceiptScanner:
    def test_scan_no_file_returns_4xx(self, user_headers):
        headers, _, _ = user_headers
        r = requests.post(f"{API}/receipts/scan", headers=headers, timeout=15)
        assert 400 <= r.status_code < 500, f"expected 4xx, got {r.status_code} {r.text}"

    def test_scan_with_valid_image_returns_parsed_fields(self, user_headers):
        headers, _, _ = user_headers
        img = _receipt_png_bytes()
        files = {"file": ("receipt.png", img, "image/png")}
        r = requests.post(f"{API}/receipts/scan", headers=headers, files=files, timeout=90)
        # Endpoint contract: 200 with parsed fields; may 502 if LLM output unparseable.
        assert r.status_code in (200, 502), f"unexpected {r.status_code} {r.text[:500]}"
        if r.status_code == 502:
            pytest.skip(f"LLM returned unparseable output for synthetic receipt: {r.text[:200]}")
        data = r.json()
        # Contract: must include these keys even if some are null
        for k in ("merchant", "date", "amount", "suggested_label", "confidence"):
            assert k in data, f"scan response missing key {k}: {data}"


# ---------- Spot-check regressions ----------

class TestRegressions:
    def test_insights(self, user_headers):
        headers, _, _ = user_headers
        r = requests.get(f"{API}/insights?period=month", headers=headers, timeout=20)
        assert r.status_code == 200, r.text
        # Should not surface legacy bucket names anywhere obvious
        assert not any(b in r.text for b in LEGACY_BUCKETS), "legacy bucket found in /api/insights response"

    def test_recurring(self, user_headers):
        headers, _, _ = user_headers
        r = requests.get(f"{API}/recurring", headers=headers, timeout=15)
        assert r.status_code == 200, r.text

    def test_transactions_listing(self, user_headers):
        headers, _, _ = user_headers
        r = requests.get(f"{API}/transactions", headers=headers, timeout=15)
        assert r.status_code == 200, r.text
