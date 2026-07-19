"""
Heuristic + user-defined auto-categorization for household transactions.

Bookkeeping-aligned classification (refreshed iteration 11):
- income              — wages, business revenue, investment income, refunds
- essentials          — housing, utilities, groceries, insurance, healthcare, childcare
- lifestyle           — dining, entertainment, shopping, travel, hobbies, personal care
- debt_service        — loan payments, credit-card payoffs, mortgage principal
- savings_investments — transfers to savings, brokerage, retirement, crypto
- taxes               — income/property/sales tax
- business            — small-biz revenue & expenses kept separate from personal
- transfers           — between own accounts (excluded from P&L by convention)
- uncategorized       — unknown
"""
from typing import Iterable

CATEGORIES = [
    "income",
    "essentials",
    "lifestyle",
    "debt_service",
    "savings_investments",
    "taxes",
    "business",
    "transfers",
    "uncategorized",
]

# Buckets surfaced to P&L net-income computation as expenses.
EXPENSE_BUCKETS = {"essentials", "lifestyle", "debt_service", "taxes", "business"}
# Buckets excluded from net-income (just shift money around).
NEUTRAL_BUCKETS = {"transfers", "savings_investments"}

# Map old bucket names → new bucket names (used in migration)
LEGACY_MAP = {
    "revenue": "income",
    "fixed_cost": "essentials",
    "discretionary": "lifestyle",
    "asset": "savings_investments",
}


# Bank-provided category column → internal classification.
BANK_CATEGORY_MAP = {
    # Income / inflows
    "deposits": "income", "deposit": "income", "income": "income",
    "interest": "income", "refund": "income", "refunds": "income",
    # Essentials
    "loans": "debt_service", "loan": "debt_service",
    "mortgage": "essentials", "rent": "essentials",
    "utilities": "essentials", "insurance": "essentials",
    "subscriptions": "essentials", "subscription": "essentials",
    "phone": "essentials", "internet": "essentials",
    "groceries": "essentials", "grocery": "essentials",
    "medical": "essentials",
    # Lifestyle
    "restaurants": "lifestyle", "dining": "lifestyle",
    "shopping": "lifestyle", "entertainment": "lifestyle",
    "gas": "lifestyle", "fuel": "lifestyle", "travel": "lifestyle",
    "home improvement": "lifestyle", "merchandise": "lifestyle",
    "personal care": "lifestyle", "auto": "lifestyle",
    "fees": "lifestyle", "fee": "lifestyle",
    # Savings & investments
    "investments": "savings_investments", "investment": "savings_investments",
    "savings": "savings_investments",
    # Transfers
    "transfers": "transfers", "transfer": "transfers",
    "atm withdrawal": "transfers",
    # Taxes
    "taxes": "taxes", "tax": "taxes",
}


def map_bank_category(raw: str | None) -> str | None:
    if not raw:
        return None
    key = str(raw).strip().lower()
    if not key or key in {"pending", "uncategorized", "other", "nan"}:
        return None
    if key in BANK_CATEGORY_MAP:
        return BANK_CATEGORY_MAP[key]
    first = key.split("/")[0].split(",")[0].strip()
    return BANK_CATEGORY_MAP.get(first)


def suggest_category(description: str, amount: float, user_rules: Iterable[dict] | None = None) -> tuple[str, str]:
    """Lightweight fallback — labels.suggest_label is the primary path now."""
    if amount > 0:
        return "income", "sign_heuristic"
    return "uncategorized", "uncategorized"
