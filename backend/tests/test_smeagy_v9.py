"""
Iteration 10 backend tests — Insights digest + dashboard + gamification.

Covers:
- GET  /api/insights?period=week|month — shape, summary deltas, savings_rate, top_labels, top_budgets, anomalies, velocity, txn_count
- GET  /api/insights/resources — 17 entries across Government / Non-profit / Firm
- GET  /api/insights/tip — deterministic-per-user, has tip / today_key / streak / badges
- POST /api/insights/tip/read — first=streak1, second-same-day=already_read, streak rollover (mongo manipulation), broken streak resets to 1, badge thresholds
- POST /api/insights/digest/send?period=week — sends and logs to email_log
- PATCH /api/preferences {digest_frequency} — valid + invalid enum
- Regression: APScheduler 4 jobs registered (daily_reports, scan_and_alert_all_budgets, weekly_digest, monthly_digest)
"""
import os
import uuid
import asyncio
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"

DEMO_EMAIL = "demo@example.com"
DEMO_PASS = "demo1234"


# ---------------- helpers ----------------
def _register():
    email = f"test_v9_{uuid.uuid4().hex[:10]}@example.com"
    r = requests.post(f"{API}/auth/register", json={
        "email": email, "password": "TestPass123!", "name": "V9 Tester"
    }, timeout=30)
    assert r.status_code in (200, 201), f"register failed: {r.status_code} {r.text}"
    return r.json()["token"], email, r.json().get("user", {}).get("user_id")


def _login_demo():
    r = requests.post(f"{API}/auth/login", json={
        "email": DEMO_EMAIL, "password": DEMO_PASS
    }, timeout=30)
    assert r.status_code == 200, f"demo login failed: {r.status_code} {r.text}"
    return r.json()["token"], r.json()["user"]["user_id"]


@pytest.fixture(scope="module")
def fresh_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    token, email, uid = _register()
    s.headers.update({"Authorization": f"Bearer {token}"})
    # auto-seed labels
    s.get(f"{API}/labels", timeout=15)
    return s, uid, email


@pytest.fixture(scope="module")
def demo_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    token, uid = _login_demo()
    s.headers.update({"Authorization": f"Bearer {token}"})
    return s, uid


# ============================================================
# RESOURCES
# ============================================================
class TestResources:
    def test_resources_shape_and_count(self, demo_client):
        client, _ = demo_client
        r = client.get(f"{API}/insights/resources", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert "resources" in data and "categories" in data
        assert set(data["categories"]) == {"Government", "Non-profit", "Firm"}
        resources = data["resources"]
        assert len(resources) == 17, f"expected 17 resources, got {len(resources)}"
        for r_ in resources:
            for k in ("title", "org", "category", "url", "description"):
                assert k in r_ and r_[k], f"missing/empty {k} in {r_}"
            assert r_["category"] in {"Government", "Non-profit", "Firm"}
            assert r_["url"].startswith("http")


# ============================================================
# INSIGHTS endpoint
# ============================================================
class TestInsights:
    def test_insights_week_shape(self, demo_client):
        client, _ = demo_client
        r = client.get(f"{API}/insights", params={"period": "week"}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        for k in ("period", "period_label", "range", "summary", "savings_rate",
                  "top_labels", "top_budgets", "new_recurring", "anomalies",
                  "velocity", "txn_count"):
            assert k in data, f"missing key {k}"
        assert data["period"] == "week"
        for k in ("revenue", "spend", "net"):
            assert k in data["summary"]
            for sk in ("current", "previous", "delta", "pct"):
                assert sk in data["summary"][k], f"summary.{k} missing {sk}"
        # range has start/end
        assert "start" in data["range"] and "end" in data["range"]
        # velocity is empty for week
        assert data["velocity"] == []
        # txn_count integer
        assert isinstance(data["txn_count"], int)

    def test_insights_month_shape(self, demo_client):
        client, _ = demo_client
        r = client.get(f"{API}/insights", params={"period": "month"}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["period"] == "month"
        # month label format YYYY-MM
        assert len(data["period_label"]) == 7 and data["period_label"][4] == "-"
        # velocity is list (may be empty); each item has the right shape
        assert isinstance(data["velocity"], list)
        for v in data["velocity"]:
            for k in ("label", "spent_so_far", "projected", "elapsed_days", "total_days"):
                assert k in v

    def test_insights_anomaly_types(self, demo_client):
        client, _ = demo_client
        r = client.get(f"{API}/insights", params={"period": "month"}, timeout=30)
        assert r.status_code == 200
        anomalies = r.json()["anomalies"]
        # demo user has 6 months of txns — likely has at least one anomaly across month period
        for a in anomalies:
            assert a["type"] in {"unusual_amount", "new_merchant"}
            for k in ("type", "txn_id", "date", "description", "amount", "label", "context"):
                assert k in a
            if a["type"] == "unusual_amount":
                assert "median" in a["context"]
                assert "multiplier" in a["context"]
                assert a["context"]["multiplier"] >= 2.0

    def test_insights_invalid_period(self, demo_client):
        client, _ = demo_client
        r = client.get(f"{API}/insights", params={"period": "yearly"}, timeout=15)
        # FastAPI Literal enforces 422 for invalid
        assert r.status_code == 422

    def test_insights_requires_auth(self):
        r = requests.get(f"{API}/insights", timeout=15)
        assert r.status_code in (401, 403)


# ============================================================
# TIP + GAMIFICATION
# ============================================================
class TestTipAndStreak:
    def test_get_tip_shape(self, fresh_client):
        client, _, _ = fresh_client
        r = client.get(f"{API}/insights/tip", timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        for k in ("tip", "today_key", "read_today", "streak",
                  "longest_streak", "reads_total", "badges"):
            assert k in data, f"missing {k}"
        # tip has fact + source (+ resource link)
        assert data["tip"]["fact"]
        assert data["tip"]["source"]
        assert data["tip"].get("resource") is not None
        # badges shape
        b = data["badges"]
        for k in ("highest_earned", "next", "earned_count", "total_badges"):
            assert k in b
        assert b["total_badges"] == 4
        # fresh user
        assert data["read_today"] is False
        assert data["streak"] == 0
        assert data["reads_total"] == 0

    def test_tip_deterministic_per_user(self, fresh_client):
        client, _, _ = fresh_client
        a = client.get(f"{API}/insights/tip", timeout=15).json()["tip"]["fact"]
        b = client.get(f"{API}/insights/tip", timeout=15).json()["tip"]["fact"]
        assert a == b

    def test_mark_read_first_then_idempotent(self, fresh_client):
        client, _, _ = fresh_client
        r = client.post(f"{API}/insights/tip/read", timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["already_read"] is False
        assert d["streak"] == 1
        assert d["reads_total"] == 1
        # second call same day
        r2 = client.post(f"{API}/insights/tip/read", timeout=15)
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["already_read"] is True
        assert d2["streak"] == 1  # unchanged
        assert d2["reads_total"] == 1  # not double-counted

    def test_streak_rollover_then_broken(self, fresh_client):
        """Manipulate Mongo to simulate yesterday + 3-days-ago to test streak logic."""
        import datetime as _dt
        from motor.motor_asyncio import AsyncIOMotorClient
        _, user_id, _ = fresh_client
        client_s, _, _ = fresh_client
        mongo_url = os.environ["MONGO_URL"]
        db_name = os.environ["DB_NAME"]

        async def _set_last_read(date_iso):
            mc = AsyncIOMotorClient(mongo_url)
            await mc[db_name].insight_state.update_one(
                {"user_id": user_id},
                {"$set": {"last_read_day": date_iso}},
                upsert=True,
            )
            mc.close()

        # Simulate "yesterday" → streak should increment to current+1
        yesterday = (_dt.datetime.now(_dt.timezone.utc).date() - _dt.timedelta(days=1)).isoformat()
        asyncio.run(_set_last_read(yesterday))
        r = client_s.post(f"{API}/insights/tip/read", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["already_read"] is False
        assert d["streak"] == 2, f"expected streak=2 after yesterday rollover, got {d['streak']}"
        assert d["reads_total"] == 2
        assert d["longest_streak"] >= 2

        # Now simulate "3 days ago" → broken streak should reset to 1
        three_days_ago = (_dt.datetime.now(_dt.timezone.utc).date() - _dt.timedelta(days=3)).isoformat()
        asyncio.run(_set_last_read(three_days_ago))
        r = client_s.post(f"{API}/insights/tip/read", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["streak"] == 1, f"expected streak=1 after broken streak, got {d['streak']}"
        assert d["reads_total"] == 3
        assert d["longest_streak"] >= 2  # preserved

    def test_badge_thresholds(self, fresh_client):
        """Push reads_total over 5 to confirm 'Curious' badge earned."""
        import datetime as _dt
        from motor.motor_asyncio import AsyncIOMotorClient
        _, user_id, _ = fresh_client
        client_s, _, _ = fresh_client
        mongo_url = os.environ["MONGO_URL"]
        db_name = os.environ["DB_NAME"]

        async def _seed(reads_total, last_read):
            mc = AsyncIOMotorClient(mongo_url)
            await mc[db_name].insight_state.update_one(
                {"user_id": user_id},
                {"$set": {"reads_total": reads_total, "last_read_day": last_read,
                          "streak": 1, "longest_streak": 2}},
                upsert=True,
            )
            mc.close()

        # Set reads_total=4 + last_read=yesterday → next read = 5 (Curious crossed)
        yesterday = (_dt.datetime.now(_dt.timezone.utc).date() - _dt.timedelta(days=1)).isoformat()
        asyncio.run(_seed(4, yesterday))
        r = client_s.post(f"{API}/insights/tip/read", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["reads_total"] == 5
        assert d.get("new_badge") is not None
        assert d["new_badge"]["threshold"] == 5
        assert d["new_badge"]["name"] == "Curious"
        assert d["badges"]["earned_count"] >= 1


# ============================================================
# PREFERENCES — digest_frequency
# ============================================================
class TestDigestPreference:
    def test_default_digest_frequency(self, fresh_client):
        client, _, _ = fresh_client
        r = client.get(f"{API}/preferences", timeout=15)
        assert r.status_code == 200
        prefs = r.json()["preferences"]
        assert prefs.get("digest_frequency") == "weekly"

    def test_set_digest_off(self, fresh_client):
        client, _, _ = fresh_client
        r = client.patch(f"{API}/preferences",
                         json={"digest_frequency": "off"}, timeout=15)
        assert r.status_code == 200
        # GET to verify persisted
        r2 = client.get(f"{API}/preferences", timeout=15)
        assert r2.json()["preferences"]["digest_frequency"] == "off"

    def test_set_digest_monthly(self, fresh_client):
        client, _, _ = fresh_client
        r = client.patch(f"{API}/preferences",
                         json={"digest_frequency": "monthly"}, timeout=15)
        assert r.status_code == 200
        r2 = client.get(f"{API}/preferences", timeout=15)
        assert r2.json()["preferences"]["digest_frequency"] == "monthly"

    def test_set_digest_invalid(self, fresh_client):
        client, _, _ = fresh_client
        r = client.patch(f"{API}/preferences",
                         json={"digest_frequency": "yearly"}, timeout=15)
        assert r.status_code in (400, 422), r.text


# ============================================================
# DIGEST EMAIL
# ============================================================
class TestDigestSend:
    def test_send_digest_week(self, demo_client):
        client, user_id = demo_client
        r = client.post(f"{API}/insights/digest/send",
                        params={"period": "week"}, timeout=60)
        # Resend may fail in CI without proper key; tolerate 200 or specific 500 message
        if r.status_code == 500 and "RESEND_API_KEY" in r.text:
            pytest.skip("RESEND not configured; skipping send test")
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["sent"] is True
        assert data["to"] == DEMO_EMAIL
        assert data["period"] == "week"

    def test_digest_logged_in_email_log(self, demo_client):
        """Verify the most recent email_log entry has kind=insights_digest."""
        from motor.motor_asyncio import AsyncIOMotorClient
        client, user_id = demo_client
        # ensure at least one send happened first (idempotent fire)
        r = client.post(f"{API}/insights/digest/send",
                        params={"period": "week"}, timeout=60)
        if r.status_code == 500 and "RESEND" in r.text:
            pytest.skip("RESEND not configured")
        mongo_url = os.environ["MONGO_URL"]
        db_name = os.environ["DB_NAME"]

        async def _find_log():
            mc = AsyncIOMotorClient(mongo_url)
            rows = await mc[db_name].email_log.find(
                {"user_id": user_id, "kind": "insights_digest"},
                {"_id": 0},
            ).sort("sent_at", -1).to_list(length=5)
            mc.close()
            return rows

        rows = asyncio.run(_find_log())
        assert len(rows) >= 1
        assert rows[0]["kind"] == "insights_digest"
        assert rows[0]["period"] in ("week", "month")


# ============================================================
# SCHEDULER — 4 jobs registered
# ============================================================
class TestSchedulerJobs:
    def test_scheduler_logs_four_jobs(self):
        """Backend log should mention all 4 scheduled jobs."""
        log_paths = [
            "/var/log/supervisor/backend.out.log",
            "/var/log/supervisor/backend.err.log",
        ]
        text = ""
        for p in log_paths:
            try:
                with open(p) as f:
                    text += f.read()[-200_000:]
            except FileNotFoundError:
                pass
        # APScheduler logs the python function name in "Added job" lines.
        found = {
            "daily": "_daily_runner" in text or "daily_reports" in text,
            "budget_alerts": "scan_and_alert_all_budgets" in text or "budget_alerts" in text,
            "weekly_digest": "scheduled_weekly_digest" in text or "weekly_digest" in text,
            "monthly_digest": "scheduled_monthly_digest" in text or "monthly_digest" in text,
        }
        missing = [k for k, v in found.items() if not v]
        assert not missing, f"missing scheduler job names in backend logs: {missing}"
