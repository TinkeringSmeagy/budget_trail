"""
One-shot data migrations executed at backend startup.
Each migration is idempotent — safe to call repeatedly.

Currently registered:
- v1_bucket_taxonomy: rename revenue/fixed_cost/discretionary/asset →
  income/essentials/lifestyle/savings_investments across transactions, labels,
  rules, and budgets. Reclassify "Loan Payment" label into debt_service.
"""
import logging
from typing import Optional

logger = logging.getLogger(__name__)

LEGACY_BUCKET_MAP = {
    "revenue": "income",
    "fixed_cost": "essentials",
    "discretionary": "lifestyle",
    "asset": "savings_investments",
}

# Special-case label-driven re-bucketing (apply after the generic map)
LABEL_BUCKET_OVERRIDES = {
    "Loan Payment": "debt_service",
    "Credit Card Payment": "debt_service",
    "Mortgage Principal": "debt_service",
    "Federal Tax": "taxes",
    "State/Local Tax": "taxes",
    "Property Tax": "taxes",
    "Business Expense": "business",
    "Business Software": "business",
    "Business Revenue": "income",
    "Account Transfer": "transfers",
    "ATM Withdrawal": "transfers",
}


async def _has_run(db, name: str) -> bool:
    doc = await db.migrations.find_one({"name": name}, {"_id": 0, "name": 1})
    return doc is not None


async def _mark_done(db, name: str, summary: dict):
    await db.migrations.update_one(
        {"name": name},
        {"$set": {"name": name, "summary": summary, "ran_at": "auto"}},
        upsert=True,
    )


async def v1_bucket_taxonomy(db) -> Optional[dict]:
    """Rename legacy bucket names everywhere they appear."""
    name = "v1_bucket_taxonomy"
    if await _has_run(db, name):
        return None

    summary = {"transactions": 0, "labels": 0, "rules": 0, "budgets": 0}

    # 1) transactions.category — generic rename
    for legacy, new in LEGACY_BUCKET_MAP.items():
        res = await db.transactions.update_many(
            {"category": legacy}, {"$set": {"category": new}}
        )
        summary["transactions"] += res.modified_count

    # 2) user_labels.bucket — generic rename
    for legacy, new in LEGACY_BUCKET_MAP.items():
        res = await db.user_labels.update_many(
            {"bucket": legacy}, {"$set": {"bucket": new}}
        )
        summary["labels"] += res.modified_count

    # 3) Apply LABEL_BUCKET_OVERRIDES — relabel transactions tagged with these
    for label_name, new_bucket in LABEL_BUCKET_OVERRIDES.items():
        # Update user_labels themselves
        await db.user_labels.update_many(
            {"name": label_name}, {"$set": {"bucket": new_bucket}}
        )
        # Update transactions tagged with this label
        res = await db.transactions.update_many(
            {"label": label_name}, {"$set": {"category": new_bucket}}
        )
        summary["transactions"] += res.modified_count

    # 4) category_rules.category — generic rename
    for legacy, new in LEGACY_BUCKET_MAP.items():
        res = await db.category_rules.update_many(
            {"category": legacy}, {"$set": {"category": new}}
        )
        summary["rules"] += res.modified_count

    # 5) budgets.scope_value when scope_type=bucket — generic rename
    for legacy, new in LEGACY_BUCKET_MAP.items():
        res = await db.budgets.update_many(
            {"scope_type": "bucket", "scope_value": legacy},
            {"$set": {"scope_value": new}},
        )
        summary["budgets"] += res.modified_count

    await _mark_done(db, name, summary)
    logger.info(f"Migration {name} done: {summary}")
    return summary


async def run_all(db):
    """Entrypoint called from server.startup."""
    try:
        await v1_bucket_taxonomy(db)
    except Exception:
        logger.exception("Migration failed")
