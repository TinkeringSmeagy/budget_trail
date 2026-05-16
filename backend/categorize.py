"""
Heuristic auto-categorization for household transactions.
Business-style classification:
- revenue: salary, paycheck, dividends, interest_in
- fixed_cost: rent, mortgage, utilities, insurance, subscriptions
- discretionary: dining, entertainment, shopping, travel
- asset: investments, savings, property, equipment purchases
- uncategorized: default
"""
import re

RULES = [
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

CATEGORIES = ["revenue", "fixed_cost", "discretionary", "asset", "uncategorized"]


def suggest_category(description: str, amount: float) -> str:
    """Return one of CATEGORIES based on description+amount sign."""
    if not description:
        return "uncategorized"
    text = description.lower()
    for cat, patterns in RULES:
        for p in patterns:
            if re.search(p, text):
                return cat
    # Heuristic by sign: positive credits to revenue, negative to discretionary
    if amount > 0:
        return "revenue"
    return "uncategorized"
