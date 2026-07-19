# Smeagy Ledger - PRD

## Problem Statement
Web app for treating household finances like a business: import bank/credit-card CSVs, reconcile each transaction with comments + receipt images, and view a business-style Household P&L (revenue, fixed costs, discretionary, assets).

## User Personas
- **Household CFO**: tracks family income vs. fixed obligations vs. discretionary spend; wants P&L.
- **Side-hustler / freelancer**: needs receipt attachments for tax/expense tracking.

## Core Requirements (static)
1. CSV upload with flexible column mapping
2. Ledger reconciliation table with inline category + comment + receipt
3. Household P&L dashboard (totals, monthly trend, expense composition)
4. Persistence with field-level AES-256-GCM encryption
5. Multi-user auth: JWT email/password + Emergent Google OAuth
6. Object storage for receipts

## Architecture
- Backend: FastAPI + Motor (MongoDB) + pycryptodome (AES-GCM) + JWT + bcrypt
- Frontend: React 19 + React Router + shadcn/ui + recharts + Phosphor Icons
- Storage: Emergent Object Storage (`smeagy-ledger/receipts/{user_id}/{uuid}.{ext}`)
- Encryption: AES-256-GCM per field (description, amount, comment)
- Categorization: keyword rule engine → GAAP-aligned buckets (income, essentials, lifestyle, savings_investments, debt_service, taxes, business, transfers, uncategorized)

## What's Been Implemented (2026-02)
- ✅ Email/password register, login, JWT (7d)
- ✅ Emergent Google OAuth via session_id exchange + httpOnly cookie
- ✅ CSV preview + import with column mapping + auto-categorization
- ✅ Transactions CRUD with field encryption
- ✅ Receipt upload/download/soft-delete via object storage
- ✅ P&L aggregation endpoint with monthly breakdown
- ✅ Dashboard with KPI cards, monthly bar chart, expense pie, P&L statement table
- ✅ Ledger reconciliation table with inline category select, comment input, receipt attach/view
- ✅ Upload wizard (drop → map → import → done)
- ✅ Swiss & High-Contrast theme (Cabinet Grotesk + IBM Plex Sans/Mono)
- ✅ 22/22 backend tests passing, frontend smoke flows verified

## Prioritized Backlog
### P1
- CSV dedup by hash(user_id+date+desc+amount) on import
- Date range filter on dashboard (per-month selector)
- Bulk re-categorize selected rows in ledger
- Export current view as CSV / PDF P&L statement

### P2
- Custom categorization rules (user-defined keyword → category)
- Multi-currency support
- Budgets per category with progress bars
- Mobile-responsive ledger (currently desktop-first)
- 2FA for email/password accounts

## Next Tasks
- Add CSV dedup
- Add month/date-range filter to dashboard
- Add export to PDF/CSV for accountant handoff

## Iteration 2 (2026-02) - Pro Subscription + Tax-Ready Export
- ✅ CSV dedup via sha256(user_id|date|desc|amount) — re-imports report `duplicates_skipped`
- ✅ Date-range filter on `/api/pl` (`from`, `to`); legacy `month` param preserved
- ✅ Dashboard period selector: All time / This month / Last month / Last 3 / YTD / Custom
- ✅ Custom user-defined categorization rules (CRUD + `/transactions/recategorize`)
  - User rules applied BEFORE built-in rules during import
- ✅ Tax-Ready Export (Pro):
  - `GET /api/export/transactions.csv` — full decrypted transaction CSV
  - `GET /api/export/pl.pdf` — formatted P&L statement (reportlab)
  - Date-range params supported on both
  - Returns 402 when not Pro
- ✅ Stripe $9/mo Pro subscription:
  - `POST /api/subscription/checkout` (server-side fixed price)
  - `GET /api/subscription/status` (active + expires_at)
  - `GET /api/subscription/checkout/status/{session_id}` (graceful fallback if Stripe API unavailable)
  - `POST /api/webhook/stripe` (credits subscription on `checkout.session.completed`)
  - Each successful payment grants 30 days; extending stacks on top of current expiry
- ✅ Frontend: `/rules`, `/billing` pages; Ledger export dropdown gated by Pro status
- ✅ Tests: 19/19 v2 passed (test_smeagy_v2.py)

## P1 Backlog
- Bulk re-categorize selected rows in ledger
- Mobile-responsive ledger (currently desktop-first)
- Email receipts of generated PDFs to user (Resend integration)

## P2 Backlog
- Multi-currency support
- Budgets per category with progress bars
- 2FA for email/password accounts
- Annual Pro plan ($90/yr — save 17%)

## Iteration 3 (2026-02) - Bulk operations + Email reports (Resend)
- ✅ Bulk re-categorize and bulk delete in Ledger:
  - `POST /api/transactions/bulk` accepts `{ids, action: categorize|delete, category?}`
  - Returns `{matched, updated}` (recategorize) so toast can show user-intended count
  - Row checkboxes, "select all", bulk action bar with category dropdown + delete + clear
- ✅ Email P&L Report via Resend (Pro-only):
  - `POST /api/email/pl-report` — generates PDF, sends with attachment, logs to `email_log`
  - Custom recipients (To + CC) with chip UI
  - Saved Contacts (CRUD) — `/api/contacts` + dedicated `/contacts` page
  - Quick-add saved contact as CC inside dialog
  - Optional note appears in email body
  - Reply-To set to sender's account email
- ✅ 19/19 v3 tests pass (`test_smeagy_v3.py`)
- ⚠️ Resend test-mode caveat: only verified account owner email can receive until a domain is verified at resend.com/domains; backend surfaces a clear 502 message and UI catches and surfaces it

## Iteration 4 (2026-02) - Import bug fix + 4 features + monetization tiers
- ✅ **CSV Import bug fixed**: Robust parsers for amounts (`- $18.94`, `+ $10.37`, `(45.00)`, currency symbols, etc.) and dates (`PENDING - MM/DD/YYYY` prefix stripped); now imports user's real 453-row CSV with 0 skips. Skip reasons + sample rows returned in response and shown in UI.
- ✅ **Bank-category auto-mapping**: Optional 4th column in Upload wizard; maps bank's labels (Groceries → discretionary, Loans → fixed_cost, Deposits → revenue, etc.)
- ✅ **Reports page** (sidebar) with scheduled monthly P&L emails:
  - Day of month + period (last_month / month-to-date / year-to-date)
  - Recipients + CC chips + saved-contact quick add + note
  - Enable/disable toggle, "Send now", last_run status
  - APScheduler daily 06:00 UTC; Pro-gated execution (Free users can create, scheduler skips with `last_status='skipped_not_pro'`)
- ✅ **Email dialog date range**: Period preset (Last month default), This month, Last 3, YTD, All time, Custom date pickers
- ✅ **Mobile responsive**: Sidebar collapses to drawer + hamburger below md; Ledger desktop table → mobile card layout
- ✅ **3-tier Stripe pricing**: Monthly $9 / 6 months $45 (save 17%) / Annual $90 (save 18%); fixed server-side, public `/api/subscription/plans` catalog
- ✅ 12/12 backend tests pass (`test_smeagy_v4.py`)

## Backlog
- P1: Auto-categorization confidence indicator (bank-mapped vs auto-suggested vs uncategorized counts in import response)
- P1: 402/502 status codes on /reports/{id}/run (currently always 200 + body flag)
- P2: UTC-safe date math for email period presets

## Iteration 5 (2026-02) - Sharing + Spending + Accessibility
- ✅ **Categorization source counts** in import response (bank_mapped/user_rule/builtin/sign_heuristic/uncategorized, always 5 keys)
- ✅ **Reports /run** now returns proper 402 (not Pro) / 502 (Resend failure) status codes
- ✅ **Annual pricing math** corrected: uses exact 12-month equivalence (17% savings, was 18%)
- ✅ **Shared dashboard links** (Pro):
  - `/api/shares` mgmt + `/api/share/{token}` public — read-only ledger/P&L/spending + CSV/PDF download
  - 30-day default expiry, owner can extend/revoke/regenerate, allow_download toggle
  - Accountant extension request workflow: POST justification → owner approves/rejects (rate-limited 3 pending)
  - Auth bug fix: reject_extension now verifies ownership before state change
  - Expired view auto-prompts extension request
- ✅ **Spending analysis** (`/api/spending` + shared `/api/share/{token}/spending`):
  - Top 15 merchants by total, by-category, monthly trend
  - Frontend Spending page with toggle (bar/donut/line) per chart
- ✅ **Profile & Settings page**:
  - Theme: Light / Dark / System (immediate apply via html data-theme)
  - Text size: small / normal / large / xlarge
  - Accessibility: dyslexic font (OpenDyslexic), high contrast, color-blind safe palette (deuteranopia/protanopia), reduce motion (also honors OS prefers-reduced-motion), underline links
  - Stored in user document, synced across devices
- ✅ 25/25 backend tests pass (`test_smeagy_v5.py`); frontend flows verified by testing agent

## Security notes
- Share tokens: 40-char hex (uuid4 x2). Adequate entropy; rate-limited extension requests.
- Preferences validation: enum-strict for theme/font/palette/text_size; name capped at 80 chars.

## Iteration 6 (2026-02) - Editable fine-grained Labels + Ledger UX
- ✅ **Two-tier categorization** model:
  - `bucket` (revenue / fixed_cost / discretionary / asset / uncategorized) – drives P&L
  - `label` (e.g. "Groceries", "Dining Out", "Salary") – user-facing fine-grained tag
  - Each label has a bucket mapping; transaction.category auto-syncs when label is set
- ✅ **`/api/labels` CRUD** (new module `labels.py`):
  - 33 default labels auto-seeded on first read (covers common household categories across all 4 buckets)
  - POST creates, PATCH renames/edits bucket/keywords/MCC and propagates rename to all transactions+rules
  - DELETE clears transaction.label refs (keeps bucket for P&L continuity) and removes label-targeted rules
- ✅ **Smart categorization engine** (priority order):
  1. User custom rules (label or bucket)
  2. History — same normalized description previously labelled → most-frequent label wins
  3. MCC code match on user labels (with prefix/range fallback for healthcare 8000-8099, airline 4500-4599, hotel 3500-3999)
  4. Bank-provided category column → match label by name
  5. Label keyword scan (longest-keyword-wins)
  6. Sign heuristic → revenue
  7. Uncategorized
- ✅ **CSV import** accepts `mcc_col` (4th optional column); stores `desc_norm` for fast history lookup; categorization summary now has 7 source keys
- ✅ **Bug fix**: pandas float64 inference on MCC column with blank cells produced "5411.0" — now stripped to "5411" so MCC categorization works on real-world CSVs
- ✅ **Rules with labels**: `POST /api/rules` now accepts `label` field; rule targeting a label auto-sets bucket from label's bucket; Rules page UI groups Apply selector by labels vs buckets-only
- ✅ **Bulk endpoint** new action: `action="label"` with `label="<name>"` or `"__clear__"`; updates both label and bucket atomically
- ✅ **Ledger UX**:
  - AlertDialog replaces `window.confirm` for delete (single + bulk) — fixes silent-noop issue in browsers blocking native confirm
  - Trash icon styled as a more prominent button with hover state + dedicated "Delete" column header
  - Mobile delete button shows text+icon (more discoverable)
  - New `LabelCombobox` component (shadcn Command + Popover) for autocomplete label picking
  - New Label column + Bucket column in desktop table; mobile cards show both
- ✅ **Frontend pages**:
  - New `/labels` route — manage labels with grouped cards, edit/delete dialogs, MCC code editor
  - Sidebar nav adds "Labels" entry
- ✅ Tests: 12/13 v6 backend tests pass (the 13th flagged MCC bug, now fixed)

## Backlog (post-iteration 6)
- P2: Re-categorize background job (re-categorize 1000+ transactions can be slow inline)
- P3: Mobile receipt scanner (OCR → auto-create transaction)
- P3: Refactor `backend/server.py` (split CSV import + transactions into separate modules)

## Iteration 7 (2026-02) - Promote-to-rule + Budgets + Recurring detection
- ✅ **Promote-to-rule** (1-click suggestion):
  - When user manually changes a transaction's label in Ledger, a sonner toast appears with action "Save rule"
  - Pattern extracted client-side: first significant lowercase word (≥4 chars, skipping numeric tokens and stop words like card/purchase/online)
  - One click POSTs /api/rules with `{pattern, label}` so future imports auto-classify the merchant
- ✅ **Budgets** (`/api/budgets`, new module `budgets.py`):
  - Scope: label OR bucket
  - Monthly calendar-period progress (recalculated on every GET)
  - Fields: amount, alert_threshold (10-150%), spent, progress, remaining, over_budget, near_limit
  - CRUD + duplicate prevention (409 on same scope+value)
  - Frontend `/budgets` page: progress bars (green / amber / red), inline cap editing, AlertDialog delete, KPI summary
- ✅ **Recurring detection** (`/api/recurring`, new module `recurring.py`):
  - Statistical analysis: ≥3 occurrences spanning ≥60 days, mean inter-arrival in {weekly, biweekly, monthly, quarterly, yearly} bands, ≥80% of amounts within 25% of median
  - Returns monthly_equivalent and total subscription burn rate
  - Frontend `/recurring` page: KPI cards, cadence-color-coded table, 1-click "Rule" promote button
- ✅ Sidebar nav adds Budgets + Recurring entries
- ✅ Tests: 15/15 v7 backend pass; frontend 100% on tested flows

## Backlog (post-iteration 7)
- P2: Re-categorize background job (handles 1000+ transactions without HTTP timeout)
- P2: Multi-account/household (invite partner with shared ledger)
- P2: Alert deliveries (push/email) when budget threshold crossed
- P3: Mobile receipt scanner (OCR → auto-create transaction)
- P3: Refactor `backend/server.py` (split CSV import + transactions into separate modules)
- P3: Multi-currency support

## Iteration 8 (2026-02) - UI/UX redesign: cohesive theme + modern cards
- ✅ **Unified theme tokens** (`index.css`): full light + dark HSL palettes for shadcn and legacy `--bg`/`--surface`/`--text-primary` aliases. All page components react to `data-theme` attribute.
- ✅ **Modern card recipe** (`.modern-card`, `.modern-card-hover`, `.kpi-card`, `.surface-tint`, `.progress-track`):
  - 12px border radius, subtle shadow, light inner highlight in dark mode, smooth hover transform
  - Applied across Ledger desktop table + mobile rows, Dashboard KPIs + P&L statement, Labels grid, Budgets list, Recurring table, Rules form/table, Reports/Contacts/Settings sections, Billing, Upload, Shares
- ✅ **High-contrast text**: H1 uses IBM Plex Sans (dropped Cabinet Grotesk — thinner strokes rendered fadedly on dark backgrounds). Computed color `rgb(250,250,250)` verified across all pages in dark mode.
- ✅ **Buttons**: rounded-md primary/outline/destructive variants with consistent hover states (`btn-primary` recipe + shadcn defaults). Ledger trash icon redesigned as a visible button with hover-to-red state. Mobile delete shows text+icon.
- ✅ **Recharts theming**: bar/pie/line colors swapped to `hsl(var(--cat-*))` so they react to theme + colorblind palette. Tooltip uses `.recharts-default-tooltip` with card styling.
- ✅ **Mobile**: Ledger mobile cards now use modern-card recipe (rounded, shadow, theme-aware). Sidebar collapses to themed top-bar via existing Layout.
- ✅ **Fixes from iteration_8 review**: Reports note textarea + Labels keyword textarea had hardcoded white bg → fixed with theme-aware classes. `App.css` hardcoded `#ffffff` → `var(--bg)`. Zero remaining hardcoded white surfaces.
- ✅ Tests: backend 15/15 regression pass; frontend 100% post-fix (theme/contrast/cards/mobile/regression all verified).

## Backlog (post-iteration 8)
- P3: Mobile receipt scanner (OCR → auto-create transaction)
- P3: Refactor `backend/server.py` (split CSV import + transactions into separate modules)
- P3: Multi-currency support
- P3: Onboarding tour for first-time users

## Iteration 9 (2026-02) - Density toggle + Async recategorize + Budget alerts
- ✅ **Ledger row density** — Settings → Appearance now has Compact / Comfortable (default) / Relaxed buttons. Persists via `preferences.ledger_density` and applies to `<html data-ledger-density>`; CSS adjusts `.ledger-table td` padding accordingly. Power users get spreadsheet density; casual users get breathable rows.
- ✅ **Background recategorize job** — new `jobs.py` module with `background_jobs` collection. POST `/api/transactions/recategorize` returns `{async:false, updated, scanned}` inline when ≤500 txns; returns `{async:true, job_id, total}` and dispatches an `asyncio.create_task` background worker when >500. Worker uses pymongo `UpdateOne` bulk batches of 200, reports progress every 100 txns. `GET /api/jobs/{id}` returns full state for polling; Rules + Labels "Re-apply" buttons poll every 1.5s and surface progress (`X/Y (Z%)`) on the button label.
- ✅ **Budget threshold alert emails** — `send_budget_alert()` in `email_service.py` sends an HTML email with progress bar via Resend whenever a budget hits its alert threshold (default 80%) or goes over. Idempotency: each `(budget, period:state)` is alerted at most once, tracked in `budget.alerts_sent`. New daily APScheduler job at 08:00 UTC (`budgets_module.scan_and_alert_all_budgets`) scans every budget across the platform. Manual POST `/api/budgets/scan-alerts` lets users force-trigger their own scan. User can opt out via Settings → Notifications → Budget alert emails switch (`preferences.budget_alert_emails`, default ON).
- ✅ Tests: 17/17 backend pass (test_smeagy_v8.py). One frontend HTML bug from review (missing `</section>` in Settings) fixed.

## Backlog (post-iteration 9)
- P3: Mobile receipt scanner (OCR → auto-create transaction)
- P3: Refactor `backend/server.py` (split CSV import + transactions into separate modules)
- P3: Multi-currency support
- P3: Onboarding tour for first-time users
- P3: Push notifications for budget alerts (currently email-only)
- P3: Admin endpoint to clear budget.alerts_sent for QA testing

## Iteration 10 (2026-02) - Insights digest + dashboard + gamified financial literacy
- ✅ **Insights page** `/insights`:
  - KPI deltas vs previous period (revenue, spending, net income + savings-rate %).
  - "Things to review" anomalies: (a) transactions >2× the median for their label, (b) brand-new merchants this period.
  - Top spending labels with progress bars, top budgets snapshot, on-pace velocity projections (monthly only), new recurring detections.
  - Curated **17 financial-literacy resources** from CFPB, MyMoney.gov, FDIC, SEC, USA.gov, IRS, NEFE, JumpStart, NFCC, AnnualCreditReport, Schwab MoneyWise, Vanguard, Fidelity, Chase, BoA/Khan Academy, Wells Fargo, Morgan Stanley. All informational, no promo. Category-filtered.
- ✅ **Gamified "Did you know?" tip**: 18 curated tips rotate deterministically (user-seeded + day-indexed). Streak counter via `insight_state` collection. 4 badge tiers (Curious 5, Engaged 15, Money-savvy 50, Financial Sage 100) with toast on unlock. Each tip links to a related resource.
- ✅ **Digest emails** (Resend HTML): manual `/api/insights/digest/send?period=week|month`; scheduled weekly Monday 09:00 UTC + monthly day=1 09:30 UTC. Opt-in via `preferences.digest_frequency` (off/weekly/monthly, default weekly). Off/Weekly/Monthly selector in Settings → Notifications.
- ✅ Resend sandbox error message bubbled up via 502 with actionable guidance (was misleading "check API key" 500).
- ✅ Tests: 16/16 backend pass (test_smeagy_v9.py); 2 digest-send tests skipped because Resend free tier only delivers to the account owner.

## Known platform limitation
**Resend sandbox** — until a sending domain is verified at resend.com/domains, the configured key delivers ONLY to the account-owner email. Digest button now surfaces this clearly. To unlock multi-recipient digests in production, verify a domain and update `SENDER_EMAIL` in `/app/backend/.env`.

## Iteration 11 (2026-02) - GAAP category migration + Receipt Scanner OCR
- ✅ **GAAP category migration**: Replaced legacy 5-bucket schema (revenue, fixed_cost, discretionary, asset) with GAAP-aligned 9-bucket schema (income, essentials, lifestyle, savings_investments, debt_service, taxes, business, transfers, uncategorized). Startup auto-migration in `backend/migrations.py` rewrites existing user data.
- ✅ **Mobile Receipt Scanner (OCR)**: `POST /api/receipts/scan` via `emergentintegrations` GPT-4o Vision. Frontend `ReceiptScanDialog.jsx` accessible from Ledger — upload photo, get parsed merchant/date/amount/suggested_label, create transaction.
- ✅ **Test suite unblock**: Deleted 8 broken legacy test files under `/app/backend/tests/` (referenced deprecated buckets), added `conftest.py` (loads `REACT_APP_BACKEND_URL` from frontend/.env), and a fresh `test_smoke.py` (3 GAAP-schema smoke tests).
- ✅ **CRITICAL fix — Insights 500**: `backend/insights.py::_totals()` was missed by the migration and still returned legacy keys, causing every `/api/insights` call to 500 with KeyError('income'). Renamed keys to income/spend/savings_investments/net. Verified with `TestRegressions::test_insights`.
- ✅ Tests: **21/21 backend pass** (`test_iteration11.py` 18 + `test_smoke.py` 3). Testing agent iteration_11 confirmed: register/login OK, PL returns all GAAP buckets and no legacy, labels seeded with GAAP buckets, PATCH rejects legacy names, CSV import produces GAAP-tagged rows, budgets/rules accept GAAP + reject legacy, receipt scanner returns parsed fields with real image, insights/recurring/transactions all 200. Frontend confirmed: Login/Dashboard/Ledger/ReceiptScanDialog all render GAAP UI.

## Iteration 12 (2026-02) - Onboarding tour + Alpha-readiness
- ✅ **OnboardingTour component** (`/app/frontend/src/components/OnboardingTour.jsx`): 6-step guided walkthrough (Welcome → Import CSV → Ledger → Receipt scanner → Insights → Done). Auto-shows on first authenticated visit (localStorage flag `smeagy_tour_seen_v1`), navigates to each step's page via `useNavigate`. Skippable via X, replayable from Settings.
- ✅ **Layout integration**: `useOnboardingTour` hook wired into `Layout.jsx` (auto-shows once); global `startOnboardingTour()` helper dispatches a window event so any component can trigger replay.
- ✅ **Settings replay button**: New "Onboarding · Product tour · Replay tour" section in Settings.
- ✅ **Google Sign-in parity on Register page**: Added "Continue with Google" button on `/register` (previously only on `/login`). Both use the same Emergent OAuth redirect (no hardcoded URLs).
- ✅ **Alpha auth verified end-to-end via curl**: `POST /api/auth/register` → token+user_id; `POST /api/auth/login` (same account) → token; duplicate register → 400. bcrypt hashing, 7-day JWT, Emergent session bridging all intact.

## Iteration 13 (2026-02) - Alpha hardening (rate limits, password reset, telemetry, landing, T&C)
- ✅ **Rate limiting** (`/app/backend/rate_limit.py`): in-memory sliding-window limiter, env-tunable (`REGISTER_RATE_LIMIT_PER_HOUR`, `LOGIN_RATE_LIMIT_PER_15MIN`). Applied: `register` 5/IP/hr, `login` 10/IP/15min, `demo` 20/IP/hr, `password-reset` 3/email/hr + 10/IP/hr, `telemetry` 30/IP/min. 429 responses include `Retry-After` header.
- ✅ **Password reset flow** (`/app/backend/password_reset.py`): `POST /api/auth/password-reset/request` (always 200, no email enumeration, invalidates prior tokens on new request), `POST /api/auth/password-reset/confirm`, `GET /dev-token` (gated by `ENABLE_DEV_PASSWORD_RESET=true`). Tokens: `secrets.token_urlsafe(32)`, 1-hr TTL, single-use, TTL index on `expires_at`. Frontend `ForgotPassword.jsx` + `ResetPassword.jsx` pages.
- ✅ **Terms of Service + Privacy Policy** (`/terms`, `/privacy`) — public pages, standalone `LegalShell` component, 10 sections each, linked from Landing footer + Register footnote.
- ✅ **Marketing landing page** (`/`) — hero, 6-feature grid, dual CTA (Try sandbox / Create account / Google), footer w/ legal links. Previously `/` redirected to `/dashboard`.
- ✅ **"Try the sandbox" demo login** — `POST /api/auth/demo` returns JWT for `DEMO_EMAIL` (default `demo@example.com`). Button on Landing hero + Landing footer + Login page. Auto-resets tour flag so demo visitors see the walkthrough.
- ✅ **Self-hosted telemetry** — backend `telemetry.py` emits structured JSON to stdout; frontend `installTelemetry()` (called from App.js) bridges `window.onerror` + `unhandledrejection` → `POST /api/telemetry/error` → `telemetry_errors` collection with 30-day TTL.
- ✅ **AuthContext optimization**: skips `GET /api/auth/me` probe on public pages when neither `smeagy_token` in localStorage nor `session_token` cookie exists — eliminates 401 console noise on Landing/Login/Register/Terms/Privacy.
- ✅ **`docs/DEPLOY.md`** — operator runbook covering Resend domain-verification steps, env-var reference, rate-limit table, telemetry inspection queries, and smoke-test cURL.
- ✅ Tests: **33 pass + 1 intentional skip** (`test_smoke.py` 3, `test_iteration11.py` 18, `test_iteration12.py` 13). Testing agent iteration_12: 100% pass — 13/13 new backend + 8/8 Playwright frontend flows.

## Iteration 14 (2026-02) - Accessibility + plain-language copy pass
- ✅ **CRITICAL fix — primary CTA button invisible until hover**: `--primary` was defined as a raw HSL triplet (`222 60% 28%`) so `bg-[var(--primary)]` computed to an invalid CSS value and rendered transparent. Only `--primary-hover` (wrapped in `hsl(...)`) worked, hence the hover-only visibility. **Fix**: bulk-migrated all `bg-[var(--primary)] / text-[var(--primary)] / border-[var(--primary)] / focus:ring-[var(--primary)]` → `hsl(var(--primary))` across 21 files (105 usages). Verified: Landing "See a live example" button now computes to `rgb(29, 54, 114)` (dark navy) with white text — high contrast (WCAG AAA).
- ✅ **Plain-language copy pass** — rewrote all customer-facing text to remove financial/technical jargon for LMI + upper-median-income households with high-school-level education:
  - **Landing hero**: "Treat your home like a business" → "Finally know where your money goes." Subhead now says "Upload your bank statements … No spreadsheets. No accountant needed. Your info stays locked up and only you can see it."
  - **Landing CTAs**: "Try the sandbox" → "See a live example"; "Create free account" → "Sign up — it's free"; "Continue with Google" → "Sign in with Google".
  - **Landing feature cards**: "Reconciliation ledger / GAAP category / Bookkeeping OCR / AES-256-GCM" → "See every transaction / Snap receipts with your phone / Simple money summary / Friendly weekly check-in / Your data stays yours / Cancel any time".
  - **Landing eyebrow**: "Built for household CFOs" → "Made for families, not accountants".
  - **Login left panel**: "Import bank CSVs, reconcile every line…" → "Upload your bank statement, look through your spending, snap photos of receipts, and see a simple weekly summary".
  - **Onboarding tour** rewritten: "1. Import a CSV / Reconcile in the Ledger / GAAP-aligned category / AES-256-GCM at rest" → "Step 1 — Add your bank statement / Step 2 — Look through your spending / Step 3 — Snap a receipt / Step 4 — Your weekly check-in".
  - **Sidebar nav** rewritten: Ledger → Transactions, Import CSV → Add statement, Recurring → Monthly bills, Contacts → People, Insights → Weekly check-in.
  - **Dashboard**: h1 "Household P&L" → "Where your money went"; "Net income · Savings rate: 61.7%" → "Money left over · You saved: 61.7% of what you brought in"; "Expense composition" → "Where you spent it"; "Statement view · Line Item · Classification" → "The details · What / Amount / Kind of spending"; table rows include examples ("Money in (paychecks, side income)", "Debt payments (credit card, loans)").
  - **Forgot password**: "Enter the email tied to your account and we'll send a one-time reset link" → "Type in the email you used to sign up and we'll send you a link to pick a new password".
  - **Settings**: "Onboarding · Product tour · Replay tour" → "Walkthrough · See the intro walkthrough again · Show me again".
- ✅ **Accessibility**: added a keyboard-only "Skip to main content" link at the top of the authenticated Layout (`data-testid="skip-to-main"`) — invisible until focused, then jumps to `#main-content`. Improves keyboard-nav experience for the app's authenticated surface.
- ✅ Lint clean on all touched files. Self-tested via Playwright screenshots: Landing button is solid navy on white; Dashboard renders plain-language h1 + KPI labels + table.

## Alpha-launch readiness snapshot (2026-02)
Ready ✅:
- Email/password register + login (with duplicate-email guard, bcrypt hashing, rate-limited)
- Emergent Google OAuth on both `/login` and `/register`
- **Password reset flow** (dev-token workaround while Resend is sandbox)
- AES-256-GCM field encryption for description/amount/comment
- Encrypted object storage for receipts
- CSV import + flexible mapping + duplicate detection
- Full P&L dashboard on GAAP buckets
- Receipt OCR scanner
- Budgets + threshold alerts, Recurring detection, Insights digest
- Onboarding tour + replay
- **Marketing landing page + Try-the-sandbox demo login**
- **Terms of Service + Privacy Policy**
- **Rate limiting** on all auth endpoints
- **Self-hosted error telemetry** (30-day TTL)
- Testing suite: 33 passing (+1 skipped)

Recommended before public alpha (P1):
- ⚠️ **Resend domain verification** — operator task, steps in `docs/DEPLOY.md`. Without this, digest + password-reset emails only deliver to Resend account owner.
- ⚠️ **Multi-worker rate limiter** — move `rate_limit.py` from in-process to Redis/Mongo before scaling backend replicas.
- ⚠️ **Kubernetes ingress XFF handling** — verify ingress strips client-supplied `X-Forwarded-For` (see code-review flag in iter_12).

Nice-to-have (P2):
- Email verification on register / CAPTCHA / 2FA / data export
- Turn off `ENABLE_DEV_PASSWORD_RESET` in prod once Resend domain is verified
- Session/token revoke UI
- Batched async telemetry writes (in-memory ring buffer → Mongo)
