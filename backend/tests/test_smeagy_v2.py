"""Backend tests for Smeagy Ledger iteration 2 (dedup, date-range PL, rules, subscription, exports)."""
import os
import io
import re
import uuid
import requests
import pytest

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE}/api"

DEMO_EMAIL = "demo@example.com"
DEMO_PW = "demo1234"
DEMO_USER_ID = "user_dd4991ae1ae8"


# ---------- Fixtures ----------
@pytest.fixture(scope="session")
def demo_headers():
    r = requests.post(f"{API}/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PW}, timeout=20)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="session")
def fresh_user():
    """A brand-new user (no subscription, no transactions)."""
    email = f"TEST_v2_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": "Passw0rd!", "name": "V2"}, timeout=20)
    assert r.status_code == 200, r.text
    tok = r.json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    me = requests.get(f"{API}/auth/me", headers=h).json()
    uid = me.get("user_id") or me.get("id")
    return {"email": email, "token": tok, "user_id": uid, "headers": h}


CSV = (
    "Date,Description,Amount\n"
    "2025-01-05,Salary ACME,5000\n"
    "2025-01-06,Rent Payment,-1500\n"
    "2025-01-07,Starbucks Coffee,-7.50\n"
    "2025-01-15,Vanguard Investment,-500\n"
    "2025-02-01,Salary ACME,5000\n"
    "2025-02-03,Netflix,-15.99\n"
)


# ---------- CSV dedup ----------
class TestCSVDedup:
    def test_dedup_on_reimport(self, demo_headers):
        # Reset
        requests.delete(f"{API}/transactions", headers=demo_headers)
        files = {"file": ("d.csv", CSV, "text/csv")}
        data = {"date_col": "Date", "description_col": "Description", "amount_col": "Amount"}
        r1 = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data)
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert d1["imported"] == 6
        assert d1["duplicates_skipped"] == 0

        # Re-import same CSV
        files = {"file": ("d.csv", CSV, "text/csv")}
        r2 = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data)
        assert r2.status_code == 200, r2.text
        d2 = r2.json()
        assert d2["imported"] == 0
        assert d2["duplicates_skipped"] == 6

        # GET verifies count unchanged
        lst = requests.get(f"{API}/transactions", headers=demo_headers).json()
        assert lst["count"] == 6


# ---------- /pl date range ----------
class TestPLDateRange:
    def test_pl_from_to(self, demo_headers):
        r = requests.get(f"{API}/pl?from=2025-01-01&to=2025-01-31", headers=demo_headers)
        assert r.status_code == 200, r.text
        d = r.json()
        for m in d["monthly"]:
            assert m["month"].startswith("2025-01")
        # Jan revenue = 5000
        assert d["totals"]["revenue"] == 5000

    def test_pl_only_from(self, demo_headers):
        r = requests.get(f"{API}/pl?from=2025-02-01", headers=demo_headers)
        assert r.status_code == 200
        d = r.json()
        for m in d["monthly"]:
            assert m["month"] >= "2025-02"

    def test_pl_month_legacy(self, demo_headers):
        r = requests.get(f"{API}/pl?month=2025-02", headers=demo_headers)
        assert r.status_code == 200
        d = r.json()
        for m in d["monthly"]:
            assert m["month"].startswith("2025-02")


# ---------- Rules CRUD + apply order ----------
class TestRules:
    def test_create_list_delete(self, fresh_user):
        h = fresh_user["headers"]
        # Empty list initially
        r0 = requests.get(f"{API}/rules", headers=h)
        assert r0.status_code == 200
        assert r0.json() == []

        # Create
        r1 = requests.post(f"{API}/rules", headers=h, json={"pattern": "MyCustomShop", "category": "fixed_cost", "priority": 10})
        assert r1.status_code == 200, r1.text
        rule = r1.json()
        assert rule["pattern"] == "MyCustomShop"
        assert rule["category"] == "fixed_cost"
        assert rule["priority"] == 10
        rid = rule["id"]

        # List
        r2 = requests.get(f"{API}/rules", headers=h)
        assert r2.status_code == 200
        assert any(rl["id"] == rid for rl in r2.json())

        # Delete
        r3 = requests.delete(f"{API}/rules/{rid}", headers=h)
        assert r3.status_code == 200

        # Verify removed
        r4 = requests.get(f"{API}/rules", headers=h)
        assert all(rl["id"] != rid for rl in r4.json())

        # Delete again -> 404
        r5 = requests.delete(f"{API}/rules/{rid}", headers=h)
        assert r5.status_code == 404

    def test_create_invalid_category(self, fresh_user):
        r = requests.post(f"{API}/rules", headers=fresh_user["headers"],
                          json={"pattern": "x", "category": "bogus", "priority": 1})
        assert r.status_code == 400

    def test_user_rule_overrides_builtin(self, fresh_user):
        """A user rule classifying 'Starbucks' as fixed_cost must beat built-in discretionary."""
        h = fresh_user["headers"]
        # Clear any prior rules
        for r in requests.get(f"{API}/rules", headers=h).json():
            requests.delete(f"{API}/rules/{r['id']}", headers=h)
        # Clear txns
        requests.delete(f"{API}/transactions", headers=h)
        # Add overriding rule
        rr = requests.post(f"{API}/rules", headers=h, json={"pattern": "starbucks", "category": "fixed_cost", "priority": 1})
        assert rr.status_code == 200

        # Import CSV with Starbucks
        files = {"file": ("c.csv", CSV, "text/csv")}
        data = {"date_col": "Date", "description_col": "Description", "amount_col": "Amount"}
        ri = requests.post(f"{API}/csv/import", headers=h, files=files, data=data)
        assert ri.status_code == 200

        items = requests.get(f"{API}/transactions", headers=h).json()["items"]
        sb = [t for t in items if "starbucks" in (t["description"] or "").lower()]
        assert sb, "Starbucks row not found"
        assert sb[0]["category"] == "fixed_cost"

    def test_recategorize_endpoint(self, fresh_user):
        h = fresh_user["headers"]
        # Add a rule that will reclassify Netflix away from built-in fixed_cost to discretionary
        rr = requests.post(f"{API}/rules", headers=h, json={"pattern": "netflix", "category": "discretionary", "priority": 1})
        assert rr.status_code == 200

        r = requests.post(f"{API}/transactions/recategorize", headers=h)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "updated" in d and "scanned" in d
        assert d["scanned"] >= 1

        items = requests.get(f"{API}/transactions", headers=h).json()["items"]
        nf = [t for t in items if "netflix" in (t["description"] or "").lower()]
        assert nf and nf[0]["category"] == "discretionary"


# ---------- Subscription ----------
class TestSubscription:
    def test_status_initially_inactive(self, fresh_user):
        r = requests.get(f"{API}/subscription/status", headers=fresh_user["headers"])
        assert r.status_code == 200
        d = r.json()
        assert d["active"] is False

    def test_checkout_creates_session(self, fresh_user):
        r = requests.post(f"{API}/subscription/checkout", headers=fresh_user["headers"],
                          json={"origin_url": BASE})
        assert r.status_code == 200, r.text
        d = r.json()
        assert "url" in d and d["url"].startswith("http")
        assert "session_id" in d and len(d["session_id"]) > 5
        # Status endpoint returns initiated
        sid = d["session_id"]
        r2 = requests.get(f"{API}/subscription/checkout/status/{sid}", headers=fresh_user["headers"])
        assert r2.status_code == 200
        # Not paid yet
        assert r2.json()["payment_status"] != "paid"

    def test_status_unauth(self):
        r = requests.get(f"{API}/subscription/status")
        assert r.status_code == 401


# ---------- Exports gating ----------
class TestExportsGating:
    def test_csv_export_402_when_not_pro(self, fresh_user):
        r = requests.get(f"{API}/export/transactions.csv", headers=fresh_user["headers"])
        assert r.status_code == 402

    def test_pdf_export_402_when_not_pro(self, fresh_user):
        r = requests.get(f"{API}/export/pl.pdf", headers=fresh_user["headers"])
        assert r.status_code == 402

    def test_export_unauth(self):
        assert requests.get(f"{API}/export/transactions.csv").status_code == 401
        assert requests.get(f"{API}/export/pl.pdf").status_code == 401


# ---------- Pro exports (granted by seeding a subscription via Mongo) ----------
@pytest.fixture(scope="class")
def pro_user(fresh_user):
    """Grant Pro to fresh_user by inserting into subscriptions collection directly."""
    import pymongo
    mongo_url = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
    db_name = os.environ.get("DB_NAME", "test_database")
    cli = pymongo.MongoClient(mongo_url)
    db = cli[db_name]
    db.subscriptions.update_one(
        {"user_id": fresh_user["user_id"]},
        {"$set": {
            "user_id": fresh_user["user_id"],
            "plan": "pro_monthly",
            "expires_at": "2099-01-01T00:00:00+00:00",
            "updated_at": "2026-01-01T00:00:00+00:00",
            "created_at": "2026-01-01T00:00:00+00:00",
        }},
        upsert=True,
    )
    yield fresh_user
    db.subscriptions.delete_one({"user_id": fresh_user["user_id"]})
    cli.close()


class TestProExports:
    def test_status_active_after_grant(self, pro_user):
        r = requests.get(f"{API}/subscription/status", headers=pro_user["headers"])
        assert r.status_code == 200
        assert r.json()["active"] is True

    def test_csv_export_works(self, pro_user):
        r = requests.get(f"{API}/export/transactions.csv", headers=pro_user["headers"])
        assert r.status_code == 200, r.text
        assert "text/csv" in r.headers.get("content-type", "")
        # CSV header present
        text = r.content.decode("utf-8")
        assert text.splitlines()[0].startswith("Date,Description,Amount")

    def test_pdf_export_works(self, pro_user):
        r = requests.get(f"{API}/export/pl.pdf", headers=pro_user["headers"])
        assert r.status_code == 200, r.text
        assert "application/pdf" in r.headers.get("content-type", "")
        assert r.content[:4] == b"%PDF"

    def test_csv_with_date_range(self, pro_user):
        r = requests.get(f"{API}/export/transactions.csv?from=2025-01-01&to=2025-01-31",
                         headers=pro_user["headers"])
        assert r.status_code == 200
        # All data rows must have dates in Jan 2025
        rows = r.content.decode("utf-8").splitlines()[1:]
        for row in rows:
            if not row.strip():
                continue
            date_field = row.split(",")[0]
            assert date_field.startswith("2025-01"), f"Date {date_field} outside Jan 2025"

    def test_pdf_with_date_range(self, pro_user):
        r = requests.get(f"{API}/export/pl.pdf?from=2025-02-01&to=2025-02-28",
                         headers=pro_user["headers"])
        assert r.status_code == 200
        assert r.content[:4] == b"%PDF"
