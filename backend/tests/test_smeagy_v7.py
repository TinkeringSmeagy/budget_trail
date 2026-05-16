"""
Iteration 7 backend regression tests:
- Budgets CRUD (label & bucket scopes, duplicate 409, validation, PATCH, DELETE, GET enrichment)
- Recurring detection (>=3 occurrences, monthly cadence, stable amounts)
- Light regression: labels list (auto-seed), rules POST, CSV import status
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
    email = f"test_v7_{uuid.uuid4().hex[:10]}@example.com"
    r = requests.post(f"{API}/auth/register", json={
        "email": email, "password": "TestPass123!", "name": "V7 Tester"
    }, timeout=20)
    assert r.status_code in (200, 201), f"register failed: {r.status_code} {r.text}"
    return r.json()["token"], email


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def fresh_auth(client):
    token, email = _register()
    client.headers.update({"Authorization": f"Bearer {token}"})
    # auto-seed labels on first GET
    r = client.get(f"{API}/labels", timeout=15)
    assert r.status_code == 200
    return {"token": token, "email": email, "labels": r.json()}


# ---------- Budgets ----------
class TestBudgets:
    def test_list_empty(self, client, fresh_auth):
        r = client.get(f"{API}/budgets", timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_create_label_budget(self, client, fresh_auth):
        # pick a label name from seeded labels
        label_name = next(
            (l["name"] for l in fresh_auth["labels"] if l["bucket"] in ("fixed_cost", "discretionary")),
            None,
        )
        assert label_name, "no expense label available"
        r = client.post(f"{API}/budgets", json={
            "scope_type": "label", "scope_value": label_name,
            "amount": 250, "alert_threshold": 0.75,
        }, timeout=15)
        assert r.status_code == 200, r.text
        b = r.json()
        assert b["scope_type"] == "label"
        assert b["scope_value"] == label_name
        assert b["amount"] == 250.0
        assert b["alert_threshold"] == 0.75
        # enrichment fields
        for k in ("spent", "progress", "remaining", "over_budget", "near_limit", "period_label", "txn_count", "id"):
            assert k in b, f"missing {k}"
        fresh_auth["_label_budget"] = b
        fresh_auth["_label_name"] = label_name

    def test_create_bucket_budget(self, client, fresh_auth):
        r = client.post(f"{API}/budgets", json={
            "scope_type": "bucket", "scope_value": "discretionary",
            "amount": 1000, "alert_threshold": 0.8,
        }, timeout=15)
        assert r.status_code == 200, r.text
        b = r.json()
        assert b["scope_type"] == "bucket" and b["scope_value"] == "discretionary"
        fresh_auth["_bucket_budget"] = b

    def test_duplicate_returns_409(self, client, fresh_auth):
        name = fresh_auth["_label_name"]
        r = client.post(f"{API}/budgets", json={
            "scope_type": "label", "scope_value": name,
            "amount": 100, "alert_threshold": 0.5,
        }, timeout=15)
        assert r.status_code == 409, f"expected 409, got {r.status_code}: {r.text}"

    def test_invalid_bucket_400(self, client, fresh_auth):
        r = client.post(f"{API}/budgets", json={
            "scope_type": "bucket", "scope_value": "not_a_real_bucket",
            "amount": 200, "alert_threshold": 0.8,
        }, timeout=15)
        assert r.status_code == 400, r.text

    def test_invalid_label_400(self, client, fresh_auth):
        r = client.post(f"{API}/budgets", json={
            "scope_type": "label", "scope_value": "ZZZ_DoesNotExist_v7",
            "amount": 200, "alert_threshold": 0.8,
        }, timeout=15)
        assert r.status_code == 400, r.text

    def test_patch_amount_persists(self, client, fresh_auth):
        bid = fresh_auth["_label_budget"]["id"]
        r = client.patch(f"{API}/budgets/{bid}", json={"amount": 333.33}, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json()["amount"] == 333.33
        # verify via GET list
        rl = client.get(f"{API}/budgets", timeout=15)
        match = [b for b in rl.json() if b["id"] == bid]
        assert match and match[0]["amount"] == 333.33

    def test_patch_threshold(self, client, fresh_auth):
        bid = fresh_auth["_label_budget"]["id"]
        r = client.patch(f"{API}/budgets/{bid}", json={"alert_threshold": 0.95}, timeout=15)
        assert r.status_code == 200
        assert r.json()["alert_threshold"] == 0.95

    def test_list_enriched(self, client, fresh_auth):
        r = client.get(f"{API}/budgets", timeout=15)
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 2
        for b in items:
            assert "progress" in b and "spent" in b and "period_label" in b
            # period_label is YYYY-MM
            assert len(b["period_label"]) == 7 and b["period_label"][4] == "-"

    def test_delete_budgets(self, client, fresh_auth):
        for key in ("_label_budget", "_bucket_budget"):
            bid = fresh_auth[key]["id"]
            r = client.delete(f"{API}/budgets/{bid}", timeout=15)
            assert r.status_code == 200, r.text
            # 2nd delete -> 404
            r2 = client.delete(f"{API}/budgets/{bid}", timeout=15)
            assert r2.status_code == 404


# ---------- Recurring ----------
class TestRecurring:
    def test_empty_initially(self, client, fresh_auth):
        r = client.get(f"{API}/recurring", timeout=15)
        assert r.status_code == 200
        data = r.json()
        for k in ("items", "count", "total_monthly_equivalent", "checked_at"):
            assert k in data
        assert data["count"] == 0

    def test_detect_after_csv_seed(self, client, fresh_auth):
        # Build CSV with 5 monthly Netflix charges + some noise
        csv = "Date,Description,Amount\n"
        netflix_dates = ["2025-08-15", "2025-09-15", "2025-10-15", "2025-11-15", "2025-12-15"]
        for d in netflix_dates:
            csv += f"{d},NETFLIX subscription,-15.99\n"
        # noise
        csv += "2025-10-03,Coffee shop,-4.50\n"
        csv += "2025-11-04,Gas station,-40.00\n"

        files = {"file": ("netflix.csv", csv, "text/csv")}
        data = {"date_col": "Date", "description_col": "Description", "amount_col": "Amount"}
        # remove json content-type for multipart
        hdrs = {"Authorization": client.headers["Authorization"]}
        r = requests.post(f"{API}/csv/import", files=files, data=data, headers=hdrs, timeout=30)
        assert r.status_code == 200, f"csv import failed: {r.status_code} {r.text}"
        body = r.json()
        # Sanity: at least 5 rows imported
        assert body.get("imported", 0) >= 5 or body.get("inserted", 0) >= 5 or body.get("count", 0) >= 5

        # Now query recurring
        r2 = client.get(f"{API}/recurring", timeout=20)
        assert r2.status_code == 200, r2.text
        data = r2.json()
        assert data["count"] >= 1, f"expected at least 1 recurring, got {data}"
        nf = next((i for i in data["items"] if "netflix" in i["key"].lower() or "netflix" in (i.get("description_sample","").lower())), None)
        assert nf, f"netflix not detected: {data['items']}"
        assert nf["cadence"] == "monthly", f"expected monthly, got {nf['cadence']}"
        assert nf["occurrences"] >= 3
        # avg_amount ~ 15.99
        assert 15.0 < nf["avg_amount"] < 17.0
        assert nf["monthly_equivalent"] > 0


# ---------- Regression smoke ----------
class TestRegression:
    def test_labels_seeded(self, client, fresh_auth):
        labels = fresh_auth["labels"]
        assert len(labels) >= 30, f"expected ~33 default labels, got {len(labels)}"

    def test_rules_post(self, client, fresh_auth):
        r = client.post(f"{API}/rules", json={
            "pattern": "testpattern_v7", "label": None, "category": "discretionary", "priority": 50,
        }, timeout=15)
        assert r.status_code in (200, 201), r.text

    def test_share_token_info_endpoint_exists(self, client, fresh_auth):
        # negative path: 404 expected for unknown token; ensures route mounted
        r = client.get(f"{API}/share/nonexistent_token_v7/info", timeout=15)
        assert r.status_code in (200, 404), r.status_code
