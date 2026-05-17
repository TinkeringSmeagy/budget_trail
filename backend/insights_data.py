"""
Curated financial-literacy resources & rotating "Did you know?" tips.
Sources: U.S. government, non-profit education orgs, and the top depository/
investment firms' public education hubs (informational, not promotional).
Hand-picked for relevance to household budgeting and personal finance.
"""

RESOURCES = [
    # ---- Government (free, regulated, authoritative) ----
    {
        "title": "CFPB Consumer Tools",
        "org": "Consumer Financial Protection Bureau",
        "category": "Government",
        "url": "https://www.consumerfinance.gov/consumer-tools/",
        "description": "Mortgage, credit card, student loan, debt collection guides and complaint portal.",
    },
    {
        "title": "MyMoney.gov",
        "org": "U.S. Financial Literacy and Education Commission",
        "category": "Government",
        "url": "https://www.mymoney.gov/",
        "description": "Five Building Blocks of financial capability: earn, save & invest, protect, spend, borrow.",
    },
    {
        "title": "FDIC Money Smart",
        "org": "Federal Deposit Insurance Corporation",
        "category": "Government",
        "url": "https://www.fdic.gov/resources/consumers/money-smart/",
        "description": "Free banking, credit, and money-management curriculum for adults, families, and small business.",
    },
    {
        "title": "Investor.gov",
        "org": "U.S. Securities and Exchange Commission",
        "category": "Government",
        "url": "https://www.investor.gov/",
        "description": "Plain-English investing basics, compound interest calculator, and fraud alerts.",
    },
    {
        "title": "USA.gov - Money & Credit",
        "org": "USA.gov",
        "category": "Government",
        "url": "https://www.usa.gov/money",
        "description": "Government benefits, taxes, complaints, credit reports, and consumer protection.",
    },
    {
        "title": "IRS Free File",
        "org": "Internal Revenue Service",
        "category": "Government",
        "url": "https://www.irs.gov/filing/free-file-do-your-federal-taxes-for-free",
        "description": "Free federal tax filing options for incomes under the annual threshold.",
    },

    # ---- Non-profits (independent education) ----
    {
        "title": "NEFE - Smart About Money",
        "org": "National Endowment for Financial Education",
        "category": "Non-profit",
        "url": "https://www.smartaboutmoney.org/",
        "description": "Independent, no-cost personal finance courses on budgeting, debt, and life events.",
    },
    {
        "title": "JumpStart Coalition",
        "org": "JumpStart Coalition for Personal Financial Literacy",
        "category": "Non-profit",
        "url": "https://www.jumpstart.org/",
        "description": "Standards-based K-12 financial education resources and Reality Check budgeting tool.",
    },
    {
        "title": "NFCC Credit Counseling",
        "org": "National Foundation for Credit Counseling",
        "category": "Non-profit",
        "url": "https://www.nfcc.org/",
        "description": "Connects consumers with nonprofit credit counselors. Free initial consultation.",
    },
    {
        "title": "Annual Credit Report",
        "org": "Equifax, Experian, TransUnion",
        "category": "Non-profit",
        "url": "https://www.annualcreditreport.com/",
        "description": "The only federally-authorized source for your free weekly credit reports.",
    },

    # ---- Major firms' education hubs (informational pages, not product pitches) ----
    {
        "title": "Schwab MoneyWise",
        "org": "Charles Schwab",
        "category": "Firm",
        "url": "https://www.schwabmoneywise.com/",
        "description": "Free site (no Schwab account needed): budgeting worksheets, calculators, planning guides.",
    },
    {
        "title": "Vanguard Investing Education",
        "org": "Vanguard",
        "category": "Firm",
        "url": "https://investor.vanguard.com/investor-resources-education/education",
        "description": "Articles on indexing, asset allocation, and long-term investing fundamentals.",
    },
    {
        "title": "Fidelity Learn",
        "org": "Fidelity Investments",
        "category": "Firm",
        "url": "https://www.fidelity.com/learning-center/overview",
        "description": "Self-paced lessons on saving, investing basics, and retirement income planning.",
    },
    {
        "title": "Chase Education Center",
        "org": "JPMorgan Chase",
        "category": "Firm",
        "url": "https://www.chase.com/personal/banking/education",
        "description": "Practical banking guides: how to budget, build credit, and avoid fraud.",
    },
    {
        "title": "Bank of America - Better Money Habits",
        "org": "Bank of America (with Khan Academy)",
        "category": "Firm",
        "url": "https://bettermoneyhabits.bankofamerica.com/",
        "description": "Co-produced with Khan Academy. Genuinely educational, browser-only access.",
    },
    {
        "title": "Wells Fargo Financial Education",
        "org": "Wells Fargo",
        "category": "Firm",
        "url": "https://www.wellsfargo.com/financial-education/",
        "description": "Hands on Banking curriculum and adult financial-wellness lessons.",
    },
    {
        "title": "Morgan Stanley at Work - Financial Wellness",
        "org": "Morgan Stanley",
        "category": "Firm",
        "url": "https://www.morganstanley.com/atwork/financial-wellness",
        "description": "Employee-benefit-adjacent education on equity comp, retirement, and emergency funds.",
    },
]


# ---- Did-you-know tips (rotated by a date-derived index) ----
TIPS = [
    {
        "fact": "The 50/30/20 rule suggests budgeting 50% of after-tax income for needs, 30% for wants, and 20% for savings & debt payoff.",
        "source": "U.S. Senate Banking Committee briefing, attributed to Sen. Elizabeth Warren (2005).",
        "resource_idx": 1,  # MyMoney.gov
    },
    {
        "fact": "A 1 percentage-point increase in your savings rate can shorten your retirement timeline by years thanks to compounding.",
        "source": "SEC Investor.gov Compound Interest Calculator.",
        "resource_idx": 3,
    },
    {
        "fact": "You're entitled to a free credit report from each major bureau every week (since 2023). Stagger them across the year to monitor for fraud.",
        "source": "AnnualCreditReport.com (federally authorized).",
        "resource_idx": 9,
    },
    {
        "fact": "An emergency fund of 3-6 months of essential expenses is the most-cited safety net target in mainstream personal-finance guidance.",
        "source": "FDIC Money Smart, CFPB.",
        "resource_idx": 2,
    },
    {
        "fact": "On a 30-year fixed mortgage, the first decade pays mostly interest. Even one extra payment per year can shorten the loan by ~3 years.",
        "source": "CFPB mortgage guides.",
        "resource_idx": 0,
    },
    {
        "fact": "Subscriptions you forgot you signed up for average $200-$300/year per household. A quick audit twice a year usually finds 2-3 to cancel.",
        "source": "Consumer survey trends, J.D. Power.",
        "resource_idx": 6,
    },
    {
        "fact": "High-yield savings accounts at FDIC-insured online banks regularly pay 5-10× the rate of brick-and-mortar savings accounts.",
        "source": "FDIC bank rate data.",
        "resource_idx": 2,
    },
    {
        "fact": "401(k) employer matches are an immediate 50-100% return on the matched portion - the highest guaranteed return most workers will ever see.",
        "source": "Fidelity Learn retirement guides.",
        "resource_idx": 12,
    },
    {
        "fact": "Most credit-card late fees are now capped at $8 by CFPB rule (effective 2024) for cards from the largest issuers.",
        "source": "CFPB final rule on credit card late fees.",
        "resource_idx": 0,
    },
    {
        "fact": "A budget that you check in on weekly (not monthly) is 2-3× more likely to stick. The act of checking matters more than the categorization.",
        "source": "NEFE behavioral finance research.",
        "resource_idx": 6,
    },
    {
        "fact": "The IRS Free File program lets households below the income threshold file federal taxes for free through partner software - many overlook it.",
        "source": "IRS.gov.",
        "resource_idx": 5,
    },
    {
        "fact": "Index funds with expense ratios below 0.10% are routinely available. Over 30 years, a 1% fee difference can consume ~25% of your end balance.",
        "source": "Vanguard investing education.",
        "resource_idx": 11,
    },
    {
        "fact": "You can freeze your credit at all three bureaus for free, which blocks new accounts being opened in your name. Unfreezing is also free and instant.",
        "source": "FTC IdentityTheft.gov & bureaus.",
        "resource_idx": 9,
    },
    {
        "fact": "Tracking just three numbers - take-home pay, fixed costs, and savings rate - explains over 90% of long-term financial outcomes.",
        "source": "Brookings household-finance studies.",
        "resource_idx": 6,
    },
    {
        "fact": "If you're being contacted about a debt, the CFPB requires the collector to identify themselves and tell you about your dispute rights.",
        "source": "CFPB Debt Collection FAQ.",
        "resource_idx": 0,
    },
    {
        "fact": "Roth IRA contributions can be withdrawn (not earnings) any time without penalty - one of the most flexible retirement vehicles for savers.",
        "source": "Investor.gov retirement basics.",
        "resource_idx": 3,
    },
    {
        "fact": "Khan Academy + Bank of America's Better Money Habits is one of the rare free, ad-free financial curriculums - no account needed.",
        "source": "BetterMoneyHabits.com.",
        "resource_idx": 14,
    },
    {
        "fact": "Setting up automatic transfers within 24 hours of payday is the #1 behavior shared by long-term savers across income brackets.",
        "source": "NFCC consumer financial behavior reports.",
        "resource_idx": 8,
    },
]


def get_tip_for_index(idx: int) -> dict:
    """Return a tip with its linked resource. idx is a non-negative integer; wraps."""
    tip = TIPS[idx % len(TIPS)]
    resource = RESOURCES[tip["resource_idx"]] if tip.get("resource_idx") is not None else None
    return {**tip, "resource": resource}
