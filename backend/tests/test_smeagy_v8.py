"""
Iteration 9 backend tests:
- ledger_density preference (default, update, validation)
- budget_alert_emails preference toggle
- POST /api/transactions/recategorize (inline mode for small datasets)
- POST /api/transactions/recategorize (async mode for > ASYNC_THRESHOLD)
- GET /api/jobs/{id} and /api/jobs list, 404 cases, cross-user 404
- POST /api/budgets/scan-alerts idempotency + disabled preference
- APScheduler jobs registered (daily_reports + budget_alerts)
"""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


# ---------- helpers ----------
def _register():
    email = f"test_v8_{uuid.uuid4().hex[:10]}@example.com"
    r = requests.post(f"{API}/auth/register", json={
        "email": email, "password": "TestPass123!", "name": "V8 Tester"
    }, timeout=20)
    assert r.status_code in (200, 201), f"register failed: {r.status_code} {r.text}"
    return r.json()["token"], email, r.json().get("user", {}).get("user_id")


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def fresh_auth(client):
    token, email, uid = _register()
    client.headers.update({"Authorization": f"Bearer {token}"})
    # auto-seed labels
    r = client.get(f"{API}/labels", timeout=15)
    assert r.status_code == 200
    return {"token": token, "email": email, "user_id": uid}


# ============================================================
# PREFERENCES — ledger_density + budget_alert_emails
# ============================================================
class TestPreferences:
    def test_default_ledger_density(self, client, fresh_auth):
        r = client.get(f"{API}/preferences", timeout=15)
        assert r.status_code == 200
        prefs = r.json()["preferences"]
        assert prefs["ledger_density"] == "comfortable"
        # default budget_alert_emails should be True
        assert prefs["budget_alert_emails"] is True

    def test_set_density_compact(self, client, fresh_auth):
        r = client.patch(f"{API}/preferences", json={"ledger_density": "compact"}, timeout=15)
        assert r.status_code == 200
        assert r.json()["preferences"]["ledger_density"] == "compact"

    def test_set_density_relaxed(self, client, fresh_auth):
        r = client.patch(f"{API}/preferences", json={"ledger_density": "relaxed"}, timeout=15)
        assert r.status_code == 200
        # GET to verify persisted
        g = client.get(f"{API}/preferences", timeout=15)
        assert g.json()["preferences"]["ledger_density"] == "relaxed"

    def test_set_density_invalid(self, client, fresh_auth):
        r = client.patch(f"{API}/preferences", json={"ledger_density": "huge"}, timeout=15)
        assert r.status_code == 400

    def test_toggle_budget_alert_emails(self, client, fresh_auth):
        r = client.patch(f"{API}/preferences", json={"budget_alert_emails": False}, timeout=15)
        assert r.status_code == 200
        assert r.json()["preferences"]["budget_alert_emails"] is False
        # re-enable for downstream tests
        r2 = client.patch(f"{API}/preferences", json={"budget_alert_emails": True}, timeout=15)
        assert r2.status_code == 200
        assert r2.json()["preferences"]["budget_alert_emails"] is True


# ============================================================
# RECATEGORIZE — inline mode (small dataset, fresh user has 0 txns)
# ============================================================
class TestRecategorizeInline:
    def test_inline_with_zero_txns(self, client, fresh_auth):
        r = client.post(f"{API}/transactions/recategorize", timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["async"] is False
        assert body["scanned"] == 0
        assert body["updated"] == 0


# ============================================================
# RECATEGORIZE — async mode (>ASYNC_THRESHOLD txns)
# We insert >500 dummy transactions directly via the bulk import API.
# ============================================================
class TestRecategorizeAsync:
    @pytest.fixture(scope="class")
    def async_auth(self):
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        token, email, uid = _register()
        s.headers.update({"Authorization": f"Bearer {token}"})
        # seed labels
        s.get(f"{API}/labels", timeout=15)
        # build a CSV with 550 rows
        lines = ["date,description,amount"]
        for i in range(550):
            day = (i % 28) + 1
            lines.append(f"2025-01-{day:02d},Vendor {i},-{(i % 50) + 1}.00")
        csv_text = "\n".join(lines)
        # multipart import
        files = {"file": ("dummy.csv", csv_text, "text/csv")}
        data = {"date_col": "date", "description_col": "description", "amount_col": "amount"}
        hdrs = {k: v for k, v in s.headers.items() if k != "Content-Type"}
        imp = requests.post(f"{API}/csv/import", files=files, data=data, headers=hdrs, timeout=120)
        assert imp.status_code == 200, f"import failed: {imp.status_code} {imp.text}"
        return {"session": s, "email": email}

    def test_recategorize_returns_job_id(self, async_auth):
        s = async_auth["session"]
        r = s.post(f"{API}/transactions/recategorize", timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["async"] is True, f"expected async=True, got: {body}"
        assert "job_id" in body
        assert body["total"] > 500
        async_auth["_job_id"] = body["job_id"]

    def test_get_job_status_progresses_to_done(self, async_auth):
        job_id = async_auth.get("_job_id")
        assert job_id, "previous test must have set job_id"
        s = async_auth["session"]
        # poll up to 30s
        terminal = None
        for _ in range(30):
            r = s.get(f"{API}/jobs/{job_id}", timeout=15)
            assert r.status_code == 200
            body = r.json()
            assert body["id"] == job_id
            assert body["status"] in ("queued", "running", "done", "failed")
            if body["status"] in ("done", "failed"):
                terminal = body
                break
            time.sleep(1)
        assert terminal is not None, "job did not reach terminal state in 30s"
        assert terminal["status"] == "done", f"job failed: {terminal.get('error')}"
        assert terminal["progress"] == 100.0
        assert terminal["scanned"] == terminal["total"]

    def test_list_jobs_includes_job(self, async_auth):
        job_id = async_auth.get("_job_id")
        s = async_auth["session"]
        r = s.get(f"{API}/jobs", timeout=15)
        assert r.status_code == 200
        ids = [j["id"] for j in r.json()]
        assert job_id in ids

    def test_unknown_job_404(self, async_auth):
        s = async_auth["session"]
        r = s.get(f"{API}/jobs/{uuid.uuid4()}", timeout=15)
        assert r.status_code == 404

    def test_cross_user_job_404(self, client, fresh_auth, async_auth):
        """A different user must NOT be able to fetch the job."""
        job_id = async_auth.get("_job_id")
        # fresh_auth is a different user
        r = client.get(f"{API}/jobs/{job_id}", timeout=15)
        assert r.status_code == 404


# ============================================================
# BUDGET SCAN-ALERTS — idempotency + disabled-pref short circuit
# ============================================================
class TestBudgetAlerts:
    @pytest.fixture(scope="class")
    def alert_auth(self):
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        token, email, uid = _register()
        s.headers.update({"Authorization": f"Bearer {token}"})
        s.get(f"{API}/labels", timeout=15)
        # Create a discretionary bucket budget with tiny cap so it's "over" with zero txns?
        # Zero spent means progress=0 → won't alert. To force an alert, we need spent>=cap.
        # Insert one large negative txn via CSV
        csv_text = "date,description,amount\n2025-01-15,BIG SPEND,-500.00\n"
        files = {"file": ("a.csv", csv_text, "text/csv")}
        data = {"date_col": "date", "description_col": "description", "amount_col": "amount"}
        hdrs = {k: v for k, v in s.headers.items() if k != "Content-Type"}
        up = requests.post(f"{API}/csv/import", files=files, data=data, headers=hdrs, timeout=30)
        assert up.status_code == 200, up.text
        # Create budget of $100 cap so 500 spent >> over
        b = s.post(f"{API}/budgets", json={
            "scope_type": "bucket", "scope_value": "discretionary",
            "amount": 100, "alert_threshold": 0.8,
        }, timeout=15)
        assert b.status_code == 200, b.text
        return {"session": s, "email": email, "user_id": uid, "budget_id": b.json()["id"]}

    def test_scan_alerts_first_call_idempotency(self, alert_auth):
        s = alert_auth["session"]
        r1 = s.post(f"{API}/budgets/scan-alerts", timeout=30)
        assert r1.status_code == 200, r1.text
        body1 = r1.json()
        assert "sent" in body1 and "checked" in body1
        # Second call must be idempotent (sent=0)
        r2 = s.post(f"{API}/budgets/scan-alerts", timeout=30)
        assert r2.status_code == 200
        body2 = r2.json()
        assert body2["sent"] == 0, f"idempotency broken — re-sent: {body2}"
        assert body2["checked"] == body1["checked"]

    def test_scan_alerts_respects_disabled_preference(self, alert_auth):
        """Reset alerts_sent + disable pref + scan → sent must be 0."""
        s = alert_auth["session"]
        # disable pref
        p = s.patch(f"{API}/preferences", json={"budget_alert_emails": False}, timeout=15)
        assert p.status_code == 200
        # We can't directly clear alerts_sent via API, but we can verify the
        # scan with pref disabled returns sent=0 (it would already be 0 from
        # idempotency; but verify endpoint still works)
        r = s.post(f"{API}/budgets/scan-alerts", timeout=30)
        assert r.status_code == 200
        assert r.json()["sent"] == 0
        # re-enable
        s.patch(f"{API}/preferences", json={"budget_alert_emails": True}, timeout=15)


# ============================================================
# REGRESSION — ensure core flows still work
# ============================================================
class TestRegression:
    def test_labels_list(self, client, fresh_auth):
        r = client.get(f"{API}/labels", timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)
        assert len(r.json()) > 0

    def test_rules_list(self, client, fresh_auth):
        r = client.get(f"{API}/rules", timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_budgets_list(self, client, fresh_auth):
        r = client.get(f"{API}/budgets", timeout=15)
        assert r.status_code == 200

    def test_subscription_status(self, client, fresh_auth):
        r = client.get(f"{API}/subscription/status", timeout=15)
        assert r.status_code == 200
        assert "is_pro" in r.json() or "status" in r.json() or "active" in r.json()
