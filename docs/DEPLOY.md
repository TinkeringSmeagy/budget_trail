# Smeagy Ledger — Deployment & Operations

Ops runbook for the alpha and beyond. This document does **not** cover
first-time infra provisioning (that's handled by the Emergent platform); it
covers the changes an operator has to make manually before opening the app to
external users.

---

## 1. Resend sending-domain verification (unlock transactional email)

By default the Resend API key ships in **sandbox mode** — the API will accept
sends but **only actually deliver mail to the account-owner's verified
email**. This means:

* Digest emails (`/api/insights/digest/send`) only reach the account owner.
* Password-reset emails (`/api/auth/password-reset/request`) only reach the
  account owner. Everyone else silently gets nothing.
* Budget-alert emails silently fail for third-party recipients.

Until we verify a sending domain the private-alpha workaround is:

* Have alpha users sign in with **Google** (Emergent OAuth) — no password
  reset required.
* Or, for password-only alpha users, use the dev helper endpoint
  `GET /api/auth/password-reset/dev-token?email=<email>` (gated by
  `ENABLE_DEV_PASSWORD_RESET=true` in `.env`) and hand the raw reset URL to
  the user out-of-band.

### Verification steps (operator action)

1. **Buy or reuse a domain** you control (e.g. `smeagyledger.com`).
2. Go to [https://resend.com/domains](https://resend.com/domains) and click
   *Add Domain*. Enter the apex domain (`smeagyledger.com`) or a subdomain
   (`mail.smeagyledger.com`, which is recommended — it isolates reputation).
3. Resend gives you **3 DNS records** (occasionally 4):
    * `TXT` at `send.<domain>` — SPF include for Resend
    * `TXT` at `resend._domainkey.<domain>` — DKIM public key
    * `MX` at `send.<domain>` → `feedback-smtp.<region>.amazonses.com`
    * *(optional)* `TXT` at `_dmarc.<domain>` for a `p=none` DMARC policy
4. Log in to your DNS provider (Cloudflare / Route53 / GoDaddy / Namecheap /
   registrar of choice) and **add each record verbatim**. Cloudflare users:
   set the DKIM/SPF records to *DNS only* (grey cloud) so Cloudflare doesn't
   proxy them.
5. Back in the Resend dashboard, click **Verify DNS records**. Propagation is
   usually 5–30 minutes but can take up to 48 hours.
6. Once verified, update the backend env:
   ```bash
   # backend/.env
   SENDER_EMAIL=noreply@mail.smeagyledger.com
   ```
   Do **not** add a display-name prefix here — some receivers reject it.
   You can format the friendly name in the `from` field of the Resend send
   call if needed (already handled in `email_service.py`).
7. Restart the backend: `sudo supervisorctl restart backend`.
8. Send a test digest: log in as any user and hit
   `POST /api/insights/digest/send?period=week`. Check the recipient inbox.

### After verification

Turn off the dev helper in production:

```bash
# backend/.env
ENABLE_DEV_PASSWORD_RESET=false
```

Restart the backend.

---

## 2. Environment variables — full reference

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGO_URL` | ✅ | MongoDB connection string (do not change key) |
| `DB_NAME` | ✅ | Database name (do not change key) |
| `JWT_SECRET` | ✅ | 64-char random hex, HS256 signing key |
| `RESEND_API_KEY` | ✅ | Resend API key |
| `SENDER_EMAIL` | ✅ | The verified `from` address for outbound mail |
| `FRONTEND_URL` | ✅ | Public frontend URL, embedded in email links (e.g. reset links) |
| `STRIPE_API_KEY` | for billing | Stripe secret key (test or live) |
| `EMERGENT_LLM_KEY` | for OCR | Emergent LLM universal key (receipt scanner + insights) |
| `ENABLE_DEV_PASSWORD_RESET` | dev only | `true` exposes `/api/auth/password-reset/dev-token` |
| `DEMO_LOGIN_ENABLED` | optional | Default `true` — the landing-page "Try sandbox" button |
| `DEMO_EMAIL` | optional | Which account the sandbox button logs into (default `demo@example.com`) |
| `CORS_ORIGINS` | optional | Comma-separated allow-list; default `*` |

---

## 3. Rate limits

All rate limits are in-memory sliding-window (see `backend/rate_limit.py`):

| Endpoint | Bucket | Limit | Window |
| --- | --- | --- | --- |
| `POST /api/auth/register` | per IP | 5 | 1 hour |
| `POST /api/auth/login` | per IP | 10 | 15 minutes |
| `POST /api/auth/demo` | per IP | 20 | 1 hour |
| `POST /api/auth/password-reset/request` | per email | 3 | 1 hour |
| `POST /api/auth/password-reset/request` | per IP | 10 | 1 hour |
| `POST /api/telemetry/error` | per IP | 30 | 1 minute |

Because the limiter is in-process, counters reset when the backend restarts —
this is intentional for alpha but should be moved to Redis before scaling to
multiple workers.

---

## 4. Telemetry (self-hosted error monitoring)

The frontend installs `window.onerror` + `unhandledrejection` handlers on app
mount (see `frontend/src/lib/telemetry.js`). Errors are POSTed to
`/api/telemetry/error` and persisted in the MongoDB `telemetry_errors`
collection with a **30-day TTL**.

To inspect errors:

```javascript
// mongosh
use smeagy_ledger
db.telemetry_errors.find({}).sort({ts:-1}).limit(20).pretty()
db.telemetry_errors.aggregate([
  { $group: { _id: "$message", count: { $sum: 1 } } },
  { $sort: { count: -1 } }, { $limit: 20 }
])
```

Backend structured JSON logs are emitted to stdout — inspect via supervisor:

```bash
tail -f /var/log/supervisor/backend.out.log
```

To swap in a hosted vendor (e.g. Sentry, Datadog) later: replace
`telemetry.report_error` with the vendor SDK — the endpoint contract stays.

---

## 5. Daily ops smoke test

Run this after any deploy:

```bash
API=$(grep REACT_APP_BACKEND_URL /app/frontend/.env | cut -d = -f2)

# 1. Auth
curl -f "$API/api/auth/me" -H "Authorization: Bearer $TOKEN" | jq

# 2. Demo login
curl -f -X POST "$API/api/auth/demo" | jq

# 3. Password reset happy path (dev)
curl -f "$API/api/auth/password-reset/dev-token?email=demo@example.com" | jq

# 4. PL renders
curl -f "$API/api/pl" -H "Authorization: Bearer $TOKEN" | jq '.totals'

# 5. Full test suite
cd /app/backend && python -m pytest tests/ -v
```
