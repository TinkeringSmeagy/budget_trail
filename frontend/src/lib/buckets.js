// Smeagy Ledger — bucket constants (must match backend categorize.py)

export const BUCKETS = [
  "income",
  "essentials",
  "lifestyle",
  "debt_service",
  "savings_investments",
  "taxes",
  "business",
  "transfers",
  "uncategorized",
];

export const BUCKET_LABEL = {
  income: "Income",
  essentials: "Essentials",
  lifestyle: "Lifestyle",
  debt_service: "Debt Service",
  savings_investments: "Savings & Investments",
  taxes: "Taxes",
  business: "Business",
  transfers: "Transfers",
  uncategorized: "Uncategorized",
};

export const BUCKET_DESC = {
  income: "Money in: wages, business revenue, investment income, refunds",
  essentials: "Must-have spending: housing, utilities, food, healthcare, childcare",
  lifestyle: "Optional spending: dining, entertainment, shopping, travel",
  debt_service: "Loan payments, credit-card payoffs, mortgage principal",
  savings_investments: "Money saved or invested for future goals",
  taxes: "Income, property, and sales taxes",
  business: "Small-business revenue and expenses (kept separate from personal)",
  transfers: "Movement between your own accounts — excluded from P&L",
  uncategorized: "Awaiting your review",
};

// Color CSS variable per bucket (defined in index.css as --cat-{bucket})
export const BUCKET_COLOR_VAR = {
  income: "var(--cat-income)",
  essentials: "var(--cat-essentials)",
  lifestyle: "var(--cat-lifestyle)",
  debt_service: "var(--cat-debt)",
  savings_investments: "var(--cat-savings)",
  taxes: "var(--cat-taxes)",
  business: "var(--cat-business)",
  transfers: "var(--cat-transfers)",
  uncategorized: "var(--cat-uncategorized)",
};
