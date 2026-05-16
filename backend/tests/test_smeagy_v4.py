"""Backend tests for Smeagy Ledger iteration 4:
- CSV import bug fix ('- $18.94', 'PENDING - 05/16/2026', parens-negative, bank_category_col)
- skip_reasons / skip_samples in response
- 3-tier Stripe plans (monthly/six_month/annual) catalog + checkout
- Report schedules CRUD + /run + cross-user isolation + Pro gating
- APScheduler started log check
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
VERIFIED = "nicesmeagol@gmail.com"

USER_CSV_PATH = "/tmp/userdata.csv"


# ---------- Fixtures ----------
@pytest.fixture(scope="session")
def mongo_db():
    cli = pymongo.MongoClient(os.environ["MONGO_URL"])
    db = cli[os.environ["DB_NAME"]]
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
def free_user():
    """Fresh user without Pro subscription."""
    email = f"TEST_v4_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register",
                      json={"email": email, "password": "Passw0rd!", "name": "V4Free"}, timeout=20)
    assert r.status_code == 200, r.text
    tok = r.json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    me = requests.get(f"{API}/auth/me", headers=h).json()
    return {"email": email, "headers": h, "user_id": me.get("user_id") or me.get("id")}


# ---------- CSV import bug fix ----------
class TestCSVImport:
    def test_userdata_csv_imports_all_rows(self, demo_headers):
        """User's real CSV (453 rows) - should import all 453 with bank_category_col."""
        assert os.path.exists(USER_CSV_PATH), "/tmp/userdata.csv missing"
        # Reset demo txns first
        requests.delete(f"{API}/transactions", headers=demo_headers)
        with open(USER_CSV_PATH, "rb") as f:
            files = {"file": ("userdata.csv", f, "text/csv")}
            data = {
                "date_col": "Transaction Date",
                "description_col": "Transaction Description",
                "amount_col": "Amount",
                "bank_category_col": "Category",
            }
            r = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data, timeout=60)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["imported"] == 453, f"Expected 453 imported, got {body}"
        assert body["skipped"] == 0, f"Expected 0 skipped, got {body}"

    def test_parens_negative_and_bad_rows_produce_skip_reasons(self, demo_headers):
        csv = (
            "Date,Description,Amount\n"
            "2026-01-05,Refund,(45.00)\n"           # parens => -45
            "2026-01-06,Coffee,- $4.50\n"           # leading minus + space + $
            "2026-01-07,Tip,+ $10.37\n"             # leading plus + space + $
            "PENDING - 01/08/2026,Pending Charge,- $18.94\n"  # pending date prefix
            "not-a-date,Bad Date,5.00\n"            # invalid_date
            "2026-01-09,,5.00\n"                    # blank_description
            "2026-01-10,Missing Amount,\n"          # invalid_amount
        )
        files = {"file": ("mix.csv", csv, "text/csv")}
        data = {"date_col": "Date", "description_col": "Description", "amount_col": "Amount"}
        r = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        # First 4 valid rows should import (or dedup if already there from prior run)
        assert (body["imported"] + body["duplicates_skipped"]) == 4, body
        assert body["skipped"] == 3, body
        assert set(body["skip_reasons"].keys()) == {"invalid_date", "blank_description", "invalid_amount"}, body["skip_reasons"]
        assert len(body["skip_samples"]) >= 3
        # Verify the parens row landed as negative 45.00
        items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        refund = [t for t in items if t["description"] == "Refund"]
        assert refund and refund[0]["amount"] == -45.0, refund
        pending = [t for t in items if t["description"] == "Pending Charge"]
        assert pending and pending[0]["amount"] == -18.94, pending
        assert pending[0]["date"] == "2026-01-08", pending  # date prefix stripped

    def test_bank_category_col_maps_to_internal_category(self, demo_headers):
        csv = (
            "Date,Description,Amount,Category\n"
            "2026-02-01,Whole Foods,-30,Groceries\n"
            "2026-02-02,Bank Deposit,1000,Deposits\n"
            "2026-02-03,Car Loan,-300,Loans\n"
        )
        files = {"file": ("bank.csv", csv, "text/csv")}
        data = {
            "date_col": "Date", "description_col": "Description",
            "amount_col": "Amount", "bank_category_col": "Category",
        }
        # Clean slate so we observe new rows
        r = requests.post(f"{API}/csv/import", headers=demo_headers, files=files, data=data, timeout=30)
        assert r.status_code == 200
        items = requests.get(f"{API}/transactions", headers=demo_headers).json()["items"]
        wf = [t for t in items if t["description"] == "Whole Foods"]
        assert wf, "Whole Foods row missing"
        # Category must NOT be uncategorized (mapping applied)
        assert wf[0]["category"] and wf[0]["category"].lower() != "uncategorized", wf[0]


# ---------- Subscription plans ----------
class TestSubscriptionPlans:
    def test_plans_public_no_auth(self):
        r = requests.get(f"{API}/subscription/plans", timeout=15)
        assert r.status_code == 200, r.text
        plans = r.json()
        # accept either list or {plans:[...]}
        if isinstance(plans, dict) and "plans" in plans:
            plans = plans["plans"]
        ids = {p.get("id") or p.get("plan_id") for p in plans}
        assert {"monthly", "six_month", "annual"}.issubset(ids), plans
        prices = {(p.get("id") or p.get("plan_id")): p.get("price") for p in plans}
        assert prices["monthly"] == 9.00
        assert prices["six_month"] == 45.00
        assert prices["annual"] == 90.00
        # savings on yearly should be > 0
        for p in plans:
            pid = p.get("id") or p.get("plan_id")
            if pid in ("six_month", "annual"):
                assert (p.get("savings_pct") or 0) > 0, p

    def test_checkout_annual(self, demo_headers, mongo_db):
        r = requests.post(f"{API}/subscription/checkout", headers=demo_headers,
                          json={"origin_url": BASE, "plan_id": "annual"}, timeout=30)
        if r.status_code == 500 and "Stripe" in r.text:
            pytest.skip("Stripe not configured in env")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("url") and body.get("session_id"), body
        # Verify duration_days=365 in payment_transactions
        tx = mongo_db.payment_transactions.find_one(
            {"session_id": body["session_id"]}, {"_id": 0}
        )
        assert tx is not None, "payment_transactions not recorded"
        assert tx.get("amount") == 90.00, tx
        assert tx.get("duration_days") == 365, tx

    def test_checkout_six_month(self, demo_headers, mongo_db):
        r = requests.post(f"{API}/subscription/checkout", headers=demo_headers,
                          json={"origin_url": BASE, "plan_id": "six_month"}, timeout=30)
        if r.status_code == 500 and "Stripe" in r.text:
            pytest.skip("Stripe not configured")
        assert r.status_code == 200, r.text
        body = r.json()
        tx = mongo_db.payment_transactions.find_one(
            {"session_id": body["session_id"]}, {"_id": 0}
        )
        assert tx and tx.get("amount") == 45.00 and tx.get("duration_days") == 180, tx


# ---------- Reports schedules ----------
class TestReports:
    def test_schedule_crud(self, demo_headers):
        # Create
        r = requests.post(f"{API}/reports", headers=demo_headers, json={
            "name": "TEST_v4_sched",
            "day_of_month": 5,
            "period": "last_month",
            "recipients": [VERIFIED],
            "cc": [],
            "note": "test note",
            "enabled": True,
        }, timeout=20)
        assert r.status_code == 200, r.text
        sched = r.json()
        sid = sched["id"]
        assert sched["period"] == "last_month"
        assert sched["day_of_month"] == 5
        assert sched["recipients"] == [VERIFIED]

        # List
        r2 = requests.get(f"{API}/reports", headers=demo_headers, timeout=20)
        assert r2.status_code == 200
        assert any(s["id"] == sid for s in r2.json())

        # Patch (toggle disabled + change period)
        r3 = requests.patch(f"{API}/reports/{sid}", headers=demo_headers, json={
            "name": "TEST_v4_sched2",
            "day_of_month": 10,
            "period": "year_to_date",
            "recipients": [VERIFIED],
            "cc": [],
            "note": None,
            "enabled": False,
        }, timeout=20)
        assert r3.status_code == 200, r3.text
        assert r3.json()["period"] == "year_to_date"
        assert r3.json()["enabled"] is False

        # Delete
        r4 = requests.delete(f"{API}/reports/{sid}", headers=demo_headers, timeout=20)
        assert r4.status_code == 200
        r5 = requests.delete(f"{API}/reports/{sid}", headers=demo_headers, timeout=20)
        assert r5.status_code == 404

    def test_schedule_invalid_period_rejected(self, demo_headers):
        r = requests.post(f"{API}/reports", headers=demo_headers, json={
            "day_of_month": 1, "period": "garbage",
            "recipients": [VERIFIED], "enabled": True,
        }, timeout=20)
        assert r.status_code in (400, 422), r.text

    def test_run_now_pro_verified_recipient_succeeds(self, demo_headers, mongo_db):
        r = requests.post(f"{API}/reports", headers=demo_headers, json={
            "name": "TEST_v4_run",
            "day_of_month": 1, "period": "last_month",
            "recipients": [VERIFIED], "enabled": True,
        }, timeout=20)
        assert r.status_code == 200
        sid = r.json()["id"]
        try:
            rr = requests.post(f"{API}/reports/{sid}/run", headers=demo_headers, timeout=60)
            assert rr.status_code == 200, rr.text
            body = rr.json()
            assert body.get("ok") is True, body
            assert body.get("email_id"), body
            doc = mongo_db.report_schedules.find_one({"id": sid}, {"_id": 0})
            assert doc["last_status"] == "sent", doc
            assert doc.get("last_run_at")
        finally:
            requests.delete(f"{API}/reports/{sid}", headers=demo_headers)

    def test_run_now_free_user_records_skipped_not_pro(self, free_user, mongo_db):
        h = free_user["headers"]
        # Free user can create schedule
        r = requests.post(f"{API}/reports", headers=h, json={
            "name": "TEST_v4_free", "day_of_month": 1, "period": "last_month",
            "recipients": [VERIFIED], "enabled": True,
        }, timeout=20)
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        try:
            rr = requests.post(f"{API}/reports/{sid}/run", headers=h, timeout=30)
            assert rr.status_code == 200, rr.text
            body = rr.json()
            assert body.get("ok") is False
            assert body.get("error") == "not_pro", body
            doc = mongo_db.report_schedules.find_one({"id": sid}, {"_id": 0})
            assert doc["last_status"] == "skipped_not_pro", doc
        finally:
            requests.delete(f"{API}/reports/{sid}", headers=h)

    def test_run_unverified_recipient_502_or_error_status(self, demo_headers, mongo_db):
        r = requests.post(f"{API}/reports", headers=demo_headers, json={
            "name": "TEST_v4_unverified", "day_of_month": 1, "period": "last_month",
            "recipients": ["unverified-test@example.com"], "enabled": True,
        }, timeout=20)
        assert r.status_code == 200
        sid = r.json()["id"]
        try:
            rr = requests.post(f"{API}/reports/{sid}/run", headers=demo_headers, timeout=30)
            # Either 502 raised OR endpoint returns ok:false; both record error status
            doc = mongo_db.report_schedules.find_one({"id": sid}, {"_id": 0})
            # last_status should start with 'error:' OR rr is 502
            if rr.status_code == 200:
                assert (doc.get("last_status") or "").startswith("error:"), doc
            else:
                assert rr.status_code == 502, rr.text
        finally:
            requests.delete(f"{API}/reports/{sid}", headers=demo_headers)

    def test_cross_user_isolation(self, demo_headers, free_user):
        # Demo creates a schedule
        r = requests.post(f"{API}/reports", headers=demo_headers, json={
            "name": "TEST_v4_iso", "day_of_month": 1, "period": "last_month",
            "recipients": [VERIFIED], "enabled": True,
        }, timeout=20)
        sid = r.json()["id"]
        try:
            # Free user must not see it
            r2 = requests.get(f"{API}/reports", headers=free_user["headers"], timeout=20)
            assert r2.status_code == 200
            assert not any(s["id"] == sid for s in r2.json())
            # Free user cannot run it
            r3 = requests.post(f"{API}/reports/{sid}/run", headers=free_user["headers"], timeout=20)
            assert r3.status_code == 404, r3.text
            # Free user cannot delete it
            r4 = requests.delete(f"{API}/reports/{sid}", headers=free_user["headers"], timeout=20)
            assert r4.status_code == 404
        finally:
            requests.delete(f"{API}/reports/{sid}", headers=demo_headers)
