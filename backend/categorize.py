"""
Heuristic + user-defined auto-categorization for household transactions.
Business-style classification:
- revenue, fixed_cost, discretionary, asset, uncategorized
"""
import re
from typing import Iterable

CATEGORIES = ["revenue", "fixed_cost", "discretionary", "asset", "uncategorized"]


# Bank-provided category column → internal classification.
# Used optionally during CSV import when the bank includes its own category column.
BANK_CATEGORY_MAP = {
    # Revenue / inflows
    "deposits": "revenue",
    "deposit": "revenue",
    "income": "revenue",
    "interest": "revenue",
    "refund": "revenue",
    "refunds": "revenue",
    # Fixed
    "loans": "fixed_cost",
    "loan": "fixed_cost",
    "mortgage": "fixed_cost",
    "rent": "fixed_cost",
    "utilities": "fixed_cost",
    "insurance": "fixed_cost",
    "subscriptions": "fixed_cost",
    "subscription": "fixed_cost",
    "phone": "fixed_cost",
    "internet": "fixed_cost",
    # Discretionary
    "groceries": "discretionary",
    "grocery": "discretionary",
    "restaurants": "discretionary",
    "dining": "discretionary",
    "shopping": "discretionary",
    "entertainment": "discretionary",
    "gas": "discretionary",
    "fuel": "discretionary",
    "travel": "discretionary",
    "home improvement": "discretionary",
    "merchandise": "discretionary",
    "personal care": "discretionary",
    "auto": "discretionary",
    "medical": "discretionary",
    "fees": "discretionary",
    "fee": "discretionary",
    # Assets
    "transfers": "asset",
    "transfer": "asset",
    "investments": "asset",
    "investment": "asset",
    "savings": "asset",
    "atm withdrawal": "asset",
}


def map_bank_category(raw: str | None) -> str | None:
    """Return internal category for a bank-provided category label, or None."""
    if not raw:
        return None
    key = str(raw).strip().lower()
    if not key or key in {"pending", "uncategorized", "other", "nan"}:
        return None
    if key in BANK_CATEGORY_MAP:
        return BANK_CATEGORY_MAP[key]
    # Try first-word match (e.g., "Groceries / Pharmacy" → Groceries)
    first = key.split("/")[0].split(",")[0].strip()
    return BANK_CATEGORY_MAP.get(first)


# Built-in fallback rules (after user-defined rules)
BUILTIN_RULES = [
    ("revenue", [
        r"\bsalary\b", r"\bpayroll\b", r"\bpaycheck\b", r"\bdeposit\b",
        r"\bdividend", r"\binterest credit\b", r"\brefund\b", r"\bbonus\b",
    ]),
    ("fixed_cost", [
        r"\brent\b", r"\bmortgage\b", r"\bcomcast\b", r"\bxfinity\b",
        r"\belectric\b", r"\bgas company\b", r"\bwater\b", r"\binternet\b",
        r"\binsurance\b", r"\bnetflix\b", r"\bspotify\b", r"\bicloud\b",
        r"\bsubscription\b", r"\bphone bill\b", r"\bverizon\b", r"\bat&t\b",
        r"\bt-mobile\b", r"\bhoa\b", r"\bgym\b",
    ]),
    ("asset", [
        r"\bvanguard\b", r"\bfidelity\b", r"\bschwab\b", r"\brobinhood\b",
        r"\b401k\b", r"\bira\b", r"\bcoinbase\b", r"\binvest\b", r"\bsavings transfer\b",
        r"\bbrokerage\b", r"\betf\b", r"\bbond\b", r"\bcrypto\b",
    ]),
    ("discretionary", [
        r"\bamazon\b", r"\bstarbucks\b", r"\buber\b", r"\blyft\b",
        r"\brestaurant\b", r"\bdoordash\b", r"\bgrubhub\b", r"\btarget\b",
        r"\bwalmart\b", r"\bcostco\b", r"\bbest buy\b", r"\bairline\b",
        r"\bhotel\b", r"\bairbnb\b", r"\bsteam\b", r"\bnintendo\b",
        r"\bapple\.com\b", r"\bgroceries\b", r"\bsafeway\b", r"\bwhole foods\b",
        r"\btrader joe\b", r"\bshell\b", r"\bchevron\b", r"\bgas station\b",
    ]),
]


def suggest_category(description: str, amount: float, user_rules: Iterable[dict] | None = None) -> str:
    """
    Return one of CATEGORIES.
    user_rules: optional list of {"pattern": "...", "category": "..."} dicts,
    applied first (in given order). Patterns are case-insensitive substrings OR
    valid regex. Pure substring tested first.
    """
    if not description:
        return "uncategorized"
    text = description.lower()

    # 1) User-defined rules (priority)
    if user_rules:
        for r in user_rules:
            pat = (r.get("pattern") or "").strip().lower()
            cat = r.get("category")
            if not pat or cat not in CATEGORIES:
                continue
            try:
                if pat in text or re.search(pat, text):
                    return cat
            except re.error:
                if pat in text:
                    return cat

    # 2) Built-in
    for cat, patterns in BUILTIN_RULES:
        for p in patterns:
            if re.search(p, text):
                return cat

    # 3) Sign heuristic
    if amount > 0:
        return "revenue"
    return "uncategorized"
