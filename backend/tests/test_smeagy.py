"""End-to-end backend tests for Smeagy Ledger."""
import os
import io
import uuid
import requests
import pytest

BASE = os.environ.get("REACT_APP_BACKEND_URL", "https://expense-reconcile-5.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"

DEMO_EMAIL = "demo@example.com"
DEMO_PW = "demo1234"


@pytest.fixture(scope="session")
def demo_token():
    r = requests.post(f"{API}/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PW}, timeout=20)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "token" in data and data["user"]["email"] == DEMO_EMAIL
    return data["token"]


@pytest.fixture(scope="session")
def demo_headers(demo_token):
    return {"Authorization": f"Bearer {demo_token}"}


@pytest.fixture(scope="session")
def second_user():
    """Register a fresh second user for isolation testing."""
    email = f"TEST_iso_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": "Passw0rd!", "name": "Iso"}, timeout=20)
    assert r.status_code == 200, r.text
    return {"email": email, "token": r.json()["token"]}


# ---------- AUTH ----------
class TestAuth:
    def test_register_new_user(self):
        email = f"TEST_reg_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{API}/auth/register", json={"email": email, "password": "Passw0rd!"})
        assert r.status_code == 200
        d = r.json()
        assert "token" in d and d["user"]["email"] == email.lower()

    def test_register_duplicate(self):
        r = requests.post(f"{API}/auth/register", json={"email": DEMO_EMAIL, "password": "x"})
        assert r.status_code == 400

    def test_login_success(self, demo_token):
        assert isinstance(demo_token, str) and len(demo_token) > 20

    def test_login_bad_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": DEMO_EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_me_with_token(self, demo_headers):
        r = requests.get(f"{API}/auth/me", headers=demo_headers)
        assert r.status_code == 200
        assert r.json()["email"] == DEMO_EMAIL

    def test_me_no_auth(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code == 401

    def test_logout(self, demo_headers):
        r = requests.post(f"{API}/auth/logout", headers=demo_headers)
        assert r.status_code == 200


# ---------- CSV ----------
CSV_CONTENT = (
    "Date,Description,Amount\n"
    "2025-01-05,Salary ACME,5000\n"
    "2025-01-06,Rent Payment,-1500\n"
    "2025-01-07,Starbucks Coffee,-7.50\n"
    "2025-01-15,Vanguard Investment,-500\n"
    "2025-02-01,Salary ACME,5000\n"
    "2025-02-03,Netflix,-15.99\n"
)


class TestCSV:
    def test_preview(self, demo_headers):
        files = {"file": ("test.csv", CSV_CONTENT, "text/csv")}
        r = requests.post(f"{API}/csv/preview", headers=demo_headers, files=files)
        assert r.status_code == 200, r.text
        d = r.json()
        assert set(d["columns"]) >= {"Date", "Description", "Amount"}
        assert len(d["sample"]) > 0

    def test_preview_unauth(self):
        files = {"file": ("test.csv", CSV_CONTENT, "text/csv")}
        r = requests.post(f"{API}/csv/preview", files=files)
        assert r.status_code == 401

    def test_import(self, demo_headers):
        # Clear existing first
        requests.delete(f"{API}/transactions", headers=demo_headers)
        files = {"file": ("test.csv", CSV_CONTENT, "text/csv")}
        data = {"date_col": "Date", "description_col": "Description", "amount_col": "Amount"}
        r = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["imported"] == 6

    def test_import_bad_columns(self, demo_headers):
        files = {"file": ("test.csv", CSV_CONTENT, "text/csv")}
        data = {"date_col": "NoCol", "description_col": "Description", "amount_col": "Amount"}
        r = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data)
        assert r.status_code == 400


# ---------- TRANSACTIONS ----------
class TestTransactions:
    def test_list(self, demo_headers):
        r = requests.get(f"{API}/transactions", headers=demo_headers)
        assert r.status_code == 200
        d = r.json()
        assert d["count"] >= 1
        # Validate decryption worked
        first = d["items"][0]
        assert "description" in first and isinstance(first["description"], str)
        assert isinstance(first["amount"], (int, float))
        assert first["category"] in {"revenue", "fixed_cost", "discretionary", "asset", "uncategorized"}

    def test_filter_category(self, demo_headers):
        r = requests.get(f"{API}/transactions?category=revenue", headers=demo_headers)
        assert r.status_code == 200
        for it in r.json()["items"]:
            assert it["category"] == "revenue"

    def test_update_category_and_comment(self, demo_headers):
        items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        assert items, "No transactions to update"
        txn_id = items[0]["id"]
        r = requests.patch(f"{API}/transactions/{txn_id}", headers=demo_headers,
                           json={"category": "discretionary", "comment": "test comment"})
        assert r.status_code == 200, r.text
        # GET to verify persistence
        items2 = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        found = next((i for i in items2 if i["id"] == txn_id), None)
        assert found and found["category"] == "discretionary"
        assert found["comment"] == "test comment"

    def test_update_invalid_category(self, demo_headers):
        items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        txn_id = items[0]["id"]
        r = requests.patch(f"{API}/transactions/{txn_id}", headers=demo_headers, json={"category": "bogus"})
        assert r.status_code == 400

    def test_update_not_found(self, demo_headers):
        r = requests.patch(f"{API}/transactions/nonexistent", headers=demo_headers, json={"category": "asset"})
        assert r.status_code == 404


# ---------- RECEIPTS ----------
PNG_BYTES = (b"\x89PNG\r\n\x1a\n" + b"\x00" * 100)  # minimal-ish png-like blob


class TestReceipts:
    def test_upload_and_download(self, demo_headers):
        items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        txn_id = items[0]["id"]
        files = {"file": ("r.png", PNG_BYTES, "image/png")}
        r = requests.post(f"{API}/transactions/{txn_id}/receipt", headers=demo_headers, files=files)
        assert r.status_code == 200, r.text
        rid = r.json()["receipt_id"]
        # download via bearer
        r2 = requests.get(f"{API}/receipts/{rid}/download", headers=demo_headers)
        assert r2.status_code == 200
        assert len(r2.content) > 0
        # txn should have receipt_id set
        items2 = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        assert any(i["id"] == txn_id and i["receipt_id"] == rid for i in items2)
        # soft delete
        r3 = requests.delete(f"{API}/receipts/{rid}", headers=demo_headers)
        assert r3.status_code == 200
        r4 = requests.get(f"{API}/receipts/{rid}/download", headers=demo_headers)
        assert r4.status_code == 404

    def test_upload_bad_mime(self, demo_headers):
        items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        txn_id = items[0]["id"]
        files = {"file": ("r.txt", b"hello", "text/plain")}
        r = requests.post(f"{API}/transactions/{txn_id}/receipt", headers=demo_headers, files=files)
        assert r.status_code == 400


# ---------- P&L ----------
class TestPL:
    def test_pl_summary(self, demo_headers):
        r = requests.get(f"{API}/pl", headers=demo_headers)
        assert r.status_code == 200
        d = r.json()
        assert "totals" in d and "net_income" in d and "monthly" in d
        assert d["totals"]["revenue"] >= 5000  # from imported CSV
        assert isinstance(d["savings_rate"], (int, float))
        assert isinstance(d["monthly"], list) and len(d["monthly"]) >= 1

    def test_pl_month_filter(self, demo_headers):
        r = requests.get(f"{API}/pl?month=2025-01", headers=demo_headers)
        assert r.status_code == 200
        d = r.json()
        for m in d["monthly"]:
            assert m["month"].startswith("2025-01")


# ---------- ISOLATION ----------
class TestIsolation:
    def test_second_user_no_access(self, second_user, demo_headers):
        h2 = {"Authorization": f"Bearer {second_user['token']}"}
        r = requests.get(f"{API}/transactions", headers=h2)
        assert r.status_code == 200
        assert r.json()["count"] == 0  # fresh user has no txns

    def test_second_user_cannot_patch_other(self, second_user, demo_headers):
        items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        txn_id = items[0]["id"]
        h2 = {"Authorization": f"Bearer {second_user['token']}"}
        r = requests.patch(f"{API}/transactions/{txn_id}", headers=h2, json={"category": "asset"})
        assert r.status_code == 404
