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
- Categorization: keyword rule engine → 5 categories (revenue, fixed_cost, discretionary, asset, uncategorized)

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
