"""Backend tests for Smeagy Ledger iteration 3:
- Bulk transactions (categorize / delete) with cross-user isolation
- Contacts CRUD
- Email P&L report (Pro gating + Resend send to verified address)
"""
import os
import uuid
import requests
import pytest
import pymongo

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE}/api"

DEMO_EMAIL = "demo@example.com"
DEMO_PW = "demo1234"
DEMO_USER_ID = "user_dd4991ae1ae8"

VERIFIED_RESEND_ADDR = "nicesmeagol@gmail.com"

CSV = (
    "Date,Description,Amount\n"
    "2025-01-05,Salary ACME,5000\n"
    "2025-01-06,Rent Payment,-1500\n"
    "2025-01-07,Starbucks Coffee,-7.50\n"
    "2025-01-15,Vanguard Investment,-500\n"
    "2025-02-01,Salary ACME,5000\n"
    "2025-02-03,Netflix,-15.99\n"
)


# ---------------- Fixtures ----------------
@pytest.fixture(scope="session")
def mongo_db():
    cli = pymongo.MongoClient(os.environ["MONGO_URL"])
    db = cli[os.environ["DB_NAME"]]
    # Ensure demo user has Pro subscription
    db.subscriptions.update_one(
        {"user_id": DEMO_USER_ID},
        {"$set": {
            "user_id": DEMO_USER_ID,
            "plan": "pro_monthly",
            "expires_at": "2099-01-01T00:00:00+00:00",
            "updated_at": "2026-01-01T00:00:00+00:00",
            "created_at": "2026-01-01T00:00:00+00:00",
        }},
        upsert=True,
    )
    yield db
    cli.close()


@pytest.fixture(scope="session")
def demo_headers(mongo_db):
    r = requests.post(f"{API}/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PW}, timeout=20)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="session")
def fresh_user():
    email = f"TEST_v3_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register",
                      json={"email": email, "password": "Passw0rd!", "name": "V3"}, timeout=20)
    assert r.status_code == 200, r.text
    tok = r.json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    me = requests.get(f"{API}/auth/me", headers=h).json()
    return {"email": email, "headers": h, "user_id": me.get("user_id") or me.get("id")}


@pytest.fixture(scope="session")
def demo_with_txns(demo_headers):
    """Reset demo transactions and import CSV."""
    requests.delete(f"{API}/transactions", headers=demo_headers)
    files = {"file": ("d.csv", CSV, "text/csv")}
    data = {"date_col": "Date", "description_col": "Description", "amount_col": "Amount"}
    r = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data)
    assert r.status_code == 200
    items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
    return {"headers": demo_headers, "items": items}


# ---------------- Bulk transactions ----------------
class TestBulkTransactions:
    def test_bulk_categorize(self, demo_with_txns):
        h = demo_with_txns["headers"]
        items = requests.get(f"{API}/transactions", headers=h).json()["items"]
        # Pick 3 items that aren't already 'asset' so modified_count == 3
        non_asset = [t for t in items if t["category"] != "asset"][:3]
        assert len(non_asset) == 3
        ids = [t["id"] for t in non_asset]
        r = requests.post(f"{API}/transactions/bulk", headers=h,
                          json={"ids": ids, "action": "categorize", "category": "asset"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["action"] == "categorize"
        assert d["category"] == "asset"
        # NOTE: backend returns `modified_count` (not `matched_count`); items
        # already in the target category won't be counted. Here we picked 3
        # non-asset items, so all 3 must be modified.
        assert d["updated"] == 3
        # Verify persistence
        after = requests.get(f"{API}/transactions", headers=h).json()["items"]
        for t in after:
            if t["id"] in ids:
                assert t["category"] == "asset"

    def test_bulk_categorize_invalid_category(self, demo_with_txns):
        h = demo_with_txns["headers"]
        items = requests.get(f"{API}/transactions", headers=h).json()["items"]
        r = requests.post(f"{API}/transactions/bulk", headers=h,
                          json={"ids": [items[0]["id"]], "action": "categorize", "category": "bogus"})
        assert r.status_code == 400

    def test_bulk_no_ids(self, demo_with_txns):
        h = demo_with_txns["headers"]
        r = requests.post(f"{API}/transactions/bulk", headers=h,
                          json={"ids": [], "action": "delete"})
        assert r.status_code == 400

    def test_bulk_unknown_action(self, demo_with_txns):
        h = demo_with_txns["headers"]
        items = requests.get(f"{API}/transactions", headers=h).json()["items"]
        r = requests.post(f"{API}/transactions/bulk", headers=h,
                          json={"ids": [items[0]["id"]], "action": "frobnicate"})
        assert r.status_code == 400

    def test_bulk_unauth(self):
        r = requests.post(f"{API}/transactions/bulk", json={"ids": ["x"], "action": "delete"})
        assert r.status_code == 401

    def test_bulk_cross_user_isolation(self, demo_with_txns, fresh_user):
        """Demo's bulk delete request with fresh_user's txn ids must NOT touch fresh_user data."""
        h_demo = demo_with_txns["headers"]
        h_other = fresh_user["headers"]
        # Import CSV for fresh_user
        files = {"file": ("c.csv", CSV, "text/csv")}
        data = {"date_col": "Date", "description_col": "Description", "amount_col": "Amount"}
        ri = requests.post(f"{API}/csv/import", headers=h_other, files=files, data=data)
        assert ri.status_code == 200
        other_items = requests.get(f"{API}/transactions", headers=h_other).json()["items"]
        assert len(other_items) > 0
        other_ids = [t["id"] for t in other_items]

        # Demo tries to bulk DELETE fresh_user's ids
        r = requests.post(f"{API}/transactions/bulk", headers=h_demo,
                          json={"ids": other_ids, "action": "delete"})
        assert r.status_code == 200
        assert r.json()["deleted"] == 0  # demo cannot delete other user's txns

        # Verify fresh_user's data is intact
        after = requests.get(f"{API}/transactions", headers=h_other).json()["items"]
        assert len(after) == len(other_items)

        # Demo tries to bulk CATEGORIZE fresh_user's ids
        r2 = requests.post(f"{API}/transactions/bulk", headers=h_demo,
                           json={"ids": other_ids, "action": "categorize", "category": "asset"})
        assert r2.status_code == 200
        assert r2.json()["updated"] == 0

    def test_bulk_delete(self, demo_with_txns):
        h = demo_with_txns["headers"]
        items = requests.get(f"{API}/transactions", headers=h).json()["items"]
        assert len(items) >= 2
        ids = [items[-1]["id"], items[-2]["id"]]
        before_count = len(items)
        r = requests.post(f"{API}/transactions/bulk", headers=h,
                          json={"ids": ids, "action": "delete"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["action"] == "delete"
        assert d["deleted"] == 2
        after = requests.get(f"{API}/transactions", headers=h).json()["items"]
        assert len(after) == before_count - 2
        remaining_ids = {t["id"] for t in after}
        for i in ids:
            assert i not in remaining_ids


# ---------------- Contacts CRUD ----------------
class TestContacts:
    def test_list_initially_empty_for_fresh_user(self, fresh_user):
        r = requests.get(f"{API}/contacts", headers=fresh_user["headers"])
        assert r.status_code == 200
        assert r.json() == []

    def test_create_contact(self, fresh_user):
        h = fresh_user["headers"]
        r = requests.post(f"{API}/contacts", headers=h,
                          json={"email": "TEST_accountant@example.com", "name": "Accountant"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["email"] == "test_accountant@example.com"
        assert d["name"] == "Accountant"
        assert "id" in d

        # Verify via list
        lst = requests.get(f"{API}/contacts", headers=h).json()
        assert any(c["id"] == d["id"] for c in lst)

    def test_create_idempotent(self, fresh_user):
        h = fresh_user["headers"]
        r1 = requests.post(f"{API}/contacts", headers=h,
                           json={"email": "TEST_dup@example.com", "name": "First"})
        assert r1.status_code == 200
        cid1 = r1.json()["id"]
        # Re-insert same email -> returns same id (idempotent)
        r2 = requests.post(f"{API}/contacts", headers=h,
                           json={"email": "TEST_dup@example.com", "name": "Second"})
        assert r2.status_code == 200
        assert r2.json()["id"] == cid1

    def test_invalid_email(self, fresh_user):
        r = requests.post(f"{API}/contacts", headers=fresh_user["headers"],
                          json={"email": "not-an-email"})
        assert r.status_code == 422

    def test_delete_contact(self, fresh_user):
        h = fresh_user["headers"]
        r1 = requests.post(f"{API}/contacts", headers=h,
                           json={"email": "TEST_todelete@example.com"})
        cid = r1.json()["id"]
        r2 = requests.delete(f"{API}/contacts/{cid}", headers=h)
        assert r2.status_code == 200
        # Verify gone
        lst = requests.get(f"{API}/contacts", headers=h).json()
        assert all(c["id"] != cid for c in lst)
        # Delete again -> 404
        r3 = requests.delete(f"{API}/contacts/{cid}", headers=h)
        assert r3.status_code == 404

    def test_unauth(self):
        assert requests.get(f"{API}/contacts").status_code == 401
        assert requests.post(f"{API}/contacts", json={"email": "a@b.com"}).status_code == 401


# ---------------- Email P&L Report ----------------
class TestEmailPLReport:
    def test_email_402_when_not_pro(self, fresh_user):
        r = requests.post(f"{API}/email/pl-report", headers=fresh_user["headers"],
                          json={"to": [VERIFIED_RESEND_ADDR]})
        assert r.status_code == 402

    def test_email_unauth(self):
        r = requests.post(f"{API}/email/pl-report", json={"to": [VERIFIED_RESEND_ADDR]})
        assert r.status_code == 401

    def test_email_success_verified_recipient(self, demo_with_txns, mongo_db):
        """Pro user sending to Resend account-owner address should succeed."""
        h = demo_with_txns["headers"]
        r = requests.post(f"{API}/email/pl-report", headers=h,
                          json={
                              "to": [VERIFIED_RESEND_ADDR],
                              "subject": "TEST_v3 P&L send",
                              "note": "Iteration 3 automated test",
                          }, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["ok"] is True
        assert d["to"] == [VERIFIED_RESEND_ADDR]
        assert d.get("email_id")
        # email_log entry persisted
        log = mongo_db.email_log.find_one({"email_id": d["email_id"]})
        assert log is not None
        assert log["kind"] == "pl_pdf"
        assert log["user_id"] == DEMO_USER_ID

    def test_email_non_verified_returns_502(self, demo_with_txns):
        """Resend test-mode rejects non-owner addresses -> backend should surface 502."""
        h = demo_with_txns["headers"]
        r = requests.post(f"{API}/email/pl-report", headers=h,
                          json={"to": [f"TEST_v3_{uuid.uuid4().hex[:6]}@example.com"]}, timeout=30)
        # Expected: 502 with helpful detail per Resend test-mode constraint
        assert r.status_code == 502, r.text
        detail = r.json().get("detail", "").lower()
        # Should mention verify / domain / testing
        assert any(k in detail for k in ["verify", "domain", "testing", "send to your own"])

    def test_email_with_cc(self, demo_with_txns):
        h = demo_with_txns["headers"]
        r = requests.post(f"{API}/email/pl-report", headers=h,
                          json={
                              "to": [VERIFIED_RESEND_ADDR],
                              "cc": [VERIFIED_RESEND_ADDR],
                              "subject": "TEST_v3 cc",
                          }, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["cc"] == [VERIFIED_RESEND_ADDR]

    def test_email_no_recipients(self, demo_with_txns):
        h = demo_with_txns["headers"]
        r = requests.post(f"{API}/email/pl-report", headers=h, json={"to": []})
        # Either Pydantic 422 or our 400
        assert r.status_code in (400, 422)
