"""
Iteration 12 tests — rate-limiting + password-reset + demo login + telemetry + T&C pages.

IMPORTANT:
- The rate limiter is IN-MEMORY. Previously-consumed hits from earlier requests
  during this test session count toward the limit. Each new test class registers
  fresh users to keep separate IP counters where possible. Order matters:
  we run register-rate-limit test LAST so it doesn't blow the register bucket
  for earlier password-reset/demo tests.
- After any mutation of demo@example.com password, we RESTORE it back to
  'demo1234' via a second dev-token flow so downstream tests continue working.
"""
import os
import uuid
import time
import pytest
import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE}/api"

DEMO_EMAIL = "demo@example.com"
DEMO_PW = "demo1234"


def _fresh_email(prefix="pytest_iter12"):
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


# ---------- Public pages (SSR / SPA HTML) ----------
class TestPublicPages:
    """The Landing / Terms / Privacy pages are React routes served by the SPA.
    The backend/frontend router should serve HTML 200 for all of them."""

    def test_landing_root_returns_html(self):
        r = requests.get(f"{BASE}/", timeout=15)
        assert r.status_code == 200, r.text[:200]
        # SPA HTML should contain the react root
        assert "<div id=\"root\"" in r.text or "<div id='root'" in r.text

    def test_terms_html(self):
        r = requests.get(f"{BASE}/terms", timeout=15)
        assert r.status_code == 200

    def test_privacy_html(self):
        r = requests.get(f"{BASE}/privacy", timeout=15)
        assert r.status_code == 200


# ---------- Demo login endpoint ----------
class TestDemoLogin:
    def test_demo_returns_jwt_and_hits_me(self):
        r = requests.post(f"{API}/auth/demo", timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("demo") is True
        token = data.get("token") or data.get("access_token")
        assert token, f"no token: {data}"
        assert data["user"]["email"] == DEMO_EMAIL

        me = requests.get(f"{API}/auth/me",
                          headers={"Authorization": f"Bearer {token}"}, timeout=15)
        assert me.status_code == 200, me.text
        assert me.json()["email"] == DEMO_EMAIL


# ---------- Password reset ----------
class TestPasswordReset:
    def test_request_reset_generic_response_existing(self):
        r = requests.post(f"{API}/auth/password-reset/request",
                          json={"email": DEMO_EMAIL}, timeout=15)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("ok") is True
        # No enumeration: message must NOT confirm account existence
        assert "not exist" not in body.get("message", "").lower()
        assert "does not" not in body.get("message", "").lower()

    def test_request_reset_nonexistent_email_also_200(self):
        r = requests.post(f"{API}/auth/password-reset/request",
                          json={"email": f"nope_{uuid.uuid4().hex[:6]}@example.com"},
                          timeout=15)
        assert r.status_code == 200, r.text

    def test_confirm_bad_token_returns_400(self):
        r = requests.post(f"{API}/auth/password-reset/confirm",
                          json={"token": "bogus-token-string-long-enough",
                                "new_password": "newpass1"}, timeout=15)
        assert r.status_code == 400, r.text

    def test_dev_token_endpoint_returns_reset_url(self):
        # Use a FRESH user so we don't need to restore anyone's password
        email = _fresh_email("pytest_iter12_pwreset")
        pw = "OriginalPass1!"
        reg = requests.post(f"{API}/auth/register",
                            json={"email": email, "password": pw}, timeout=15)
        assert reg.status_code in (200, 201), reg.text

        r = requests.get(f"{API}/auth/password-reset/dev-token",
                         params={"email": email}, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "reset_url" in data
        assert "/reset-password?token=" in data["reset_url"]
        token = data["reset_url"].split("token=", 1)[1]
        assert len(token) >= 16

    def test_full_reset_flow_and_restore_demo_password(self):
        """End-to-end: request dev token for demo@example.com, reset password,
        verify login with new password works, then RESTORE the demo password
        back to 'demo1234'.
        """
        # 1) Get a dev-token
        r = requests.get(f"{API}/auth/password-reset/dev-token",
                         params={"email": DEMO_EMAIL}, timeout=15)
        # If email-rate-limit already exhausted by prior tests, skip gracefully
        if r.status_code == 429:
            pytest.skip("password-reset per-email rate limit already exhausted this session")
        assert r.status_code == 200, r.text
        token = r.json()["reset_url"].split("token=", 1)[1]

        # 2) Reset the password to a temp value
        temp_pw = f"TempReset_{uuid.uuid4().hex[:6]}!"
        r2 = requests.post(f"{API}/auth/password-reset/confirm",
                           json={"token": token, "new_password": temp_pw}, timeout=15)
        assert r2.status_code == 200, r2.text
        assert r2.json().get("ok") is True

        # 3) Verify login with new password works
        r3 = requests.post(f"{API}/auth/login",
                           json={"email": DEMO_EMAIL, "password": temp_pw}, timeout=15)
        assert r3.status_code == 200, r3.text
        assert (r3.json().get("token") or r3.json().get("access_token"))

        # 4) Verify token is single-use (2nd reset attempt with same token fails)
        r4 = requests.post(f"{API}/auth/password-reset/confirm",
                           json={"token": token, "new_password": "another1"}, timeout=15)
        assert r4.status_code == 400, r4.text

        # 5) RESTORE the demo password to 'demo1234' via another dev token
        r5 = requests.get(f"{API}/auth/password-reset/dev-token",
                          params={"email": DEMO_EMAIL}, timeout=15)
        assert r5.status_code == 200, f"restore step failed to get token: {r5.text}"
        restore_token = r5.json()["reset_url"].split("token=", 1)[1]
        r6 = requests.post(f"{API}/auth/password-reset/confirm",
                           json={"token": restore_token, "new_password": DEMO_PW}, timeout=15)
        assert r6.status_code == 200, r6.text

        # 6) Confirm original credentials work again
        r7 = requests.post(f"{API}/auth/login",
                           json={"email": DEMO_EMAIL, "password": DEMO_PW}, timeout=15)
        assert r7.status_code == 200, f"demo password NOT restored: {r7.text}"


# ---------- Telemetry ----------
class TestTelemetry:
    def test_telemetry_error_accepts_anonymous(self):
        r = requests.post(f"{API}/telemetry/error",
                          json={"message": "pytest-iter12 telemetry sanity check",
                                "url": "http://test/", "meta": {"agent": "pytest"}},
                          timeout=15)
        assert r.status_code == 200, r.text
        assert r.json().get("ok") is True

    def test_telemetry_error_validates_message(self):
        r = requests.post(f"{API}/telemetry/error", json={}, timeout=15)
        assert r.status_code == 422


# ---------- Rate limiting (runs LAST; uses fresh emails to avoid poisoning) ----------
class TestRateLimit:
    def test_password_reset_per_email_rate_limits_at_4th(self):
        # Use a *fresh* email (no user needs to exist — request endpoint is always 200)
        email = _fresh_email("rl_pwreset")
        results = []
        for i in range(4):
            r = requests.post(f"{API}/auth/password-reset/request",
                              json={"email": email}, timeout=15)
            results.append(r.status_code)
            time.sleep(0.05)
        # First 3 must be 200; 4th must be 429
        assert results[:3] == [200, 200, 200], results
        assert results[3] == 429, f"expected 429 on 4th, got {results}"

    def test_register_rate_limits_at_6th_from_same_ip(self):
        # Read the configured limit (env-overridable for preview) so this test
        # is portable between local (default=5) and preview (env-bumped).
        limit = int(os.environ.get("REGISTER_RATE_LIMIT_PER_HOUR", "5"))
        if limit > 20:
            import pytest
            pytest.skip(f"REGISTER_RATE_LIMIT_PER_HOUR={limit} > 20 — skipping to avoid burst-registering many users")
        # Fire limit+2 attempts and expect at least one 429.
        codes = []
        for i in range(limit + 2):
            email = _fresh_email("rl_reg")
            r = requests.post(f"{API}/auth/register",
                              json={"email": email, "password": "TestPass123!"},
                              timeout=15)
            codes.append(r.status_code)
            if r.status_code == 429:
                # Confirm Retry-After header is present
                assert "retry-after" in {k.lower() for k in r.headers.keys()}, \
                    f"Retry-After header missing: {dict(r.headers)}"
                break
        assert 429 in codes, (
            f"expected a 429 within {limit + 2} register attempts (limit={limit}), got {codes}"
        )
