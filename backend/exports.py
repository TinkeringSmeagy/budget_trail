"""
Export endpoints (CSV + PDF) - gated behind Pro subscription.
"""
import io
import csv
from datetime import datetime, timezone
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Request, Query
from fastapi.responses import StreamingResponse

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
)

from encryption import decrypt_str, decrypt_float
from categorize import CATEGORIES
import subscription

router = APIRouter(prefix="/api/export")
_db = None


def attach_db(db):
    global _db
    _db = db


async def _require_pro(request: Request):
    from auth import current_user
    user = await current_user(
        authorization=request.headers.get("authorization"),
        session_token=request.cookies.get("session_token"),
    )
    status = await subscription.is_pro(user["user_id"])
    if not status["active"]:
        raise HTTPException(402, "Pro subscription required")
    return user


def _date_filter(from_: Optional[str], to: Optional[str]) -> dict:
    if not from_ and not to:
        return {}
    f = {}
    if from_:
        f["$gte"] = from_
    if to:
        f["$lte"] = to
    return {"date": f}


@router.get("/transactions.csv")
async def export_csv(
    request: Request,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
):
    user = await _require_pro(request)
    q = {"user_id": user["user_id"], **_date_filter(from_, to)}
    rows = await _db.transactions.find(q, {"_id": 0}).sort("date", 1).to_list(length=100000)

    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Date", "Description", "Amount", "Category", "Comment", "Source File", "Has Receipt"])
    for d in rows:
        w.writerow([
            d.get("date", ""),
            decrypt_str(d.get("description_enc")) or "",
            f"{decrypt_float(d.get('amount_enc')) or 0:.2f}",
            d.get("category", ""),
            decrypt_str(d.get("comment_enc")) or "",
            d.get("source_file", ""),
            "yes" if d.get("receipt_id") else "no",
        ])
    data = buf.getvalue().encode("utf-8")
    fname = f"smeagy-transactions-{datetime.now().strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        io.BytesIO(data),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.get("/pl.pdf")
async def export_pl_pdf(
    request: Request,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
):
    user = await _require_pro(request)
    q = {"user_id": user["user_id"], **_date_filter(from_, to)}
    rows = await _db.transactions.find(q, {"_id": 0}).to_list(length=100000)

    totals = {c: 0.0 for c in CATEGORIES}
    for d in rows:
        amt = abs(decrypt_float(d.get("amount_enc")) or 0.0)
        cat = d.get("category", "uncategorized")
        totals[cat if cat in totals else "uncategorized"] += amt
    net = totals["revenue"] - totals["fixed_cost"] - totals["discretionary"]

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=LETTER, topMargin=0.6 * inch, bottomMargin=0.6 * inch)
    styles = getSampleStyleSheet()
    h_style = ParagraphStyle("h", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=22, spaceAfter=4)
    sub_style = ParagraphStyle("s", parent=styles["Normal"], fontName="Helvetica", fontSize=10, textColor=colors.grey, spaceAfter=18)
    label_style = ParagraphStyle("l", parent=styles["Normal"], fontName="Helvetica", fontSize=9, textColor=colors.grey, spaceAfter=2)

    period = ""
    if from_ or to:
        period = f"{from_ or '—'}  to  {to or '—'}"
    else:
        period = "All time"

    story = []
    story.append(Paragraph("SMEAGY LEDGER", label_style))
    story.append(Paragraph("Household P&amp;L Statement", h_style))
    story.append(Paragraph(f"Period: {period} &nbsp;&nbsp;·&nbsp;&nbsp; Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} &nbsp;&nbsp;·&nbsp;&nbsp; User: {user['email']}", sub_style))

    def fmt(n):
        return f"${n:,.2f}"

    table_data = [
        ["Line Item", "Amount", "Classification"],
        ["Total Revenue", fmt(totals["revenue"]), "Revenue"],
        ["Fixed Operating Costs", f"({fmt(totals['fixed_cost'])})", "Fixed Cost"],
        ["Discretionary Spending", f"({fmt(totals['discretionary'])})", "Discretionary"],
        ["Net Income", fmt(net), "—"],
        ["Asset Allocations", fmt(totals["asset"]), "Asset"],
        ["Uncategorized", fmt(totals["uncategorized"]), "Uncategorized"],
    ]
    tbl = Table(table_data, colWidths=[3.0 * inch, 1.8 * inch, 1.8 * inch])
    tbl.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F3F4F6")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#4B5563")),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("LINEBELOW", (0, 0), (-1, 0), 1, colors.HexColor("#111827")),
        ("LINEBELOW", (0, 3), (-1, 3), 0.5, colors.HexColor("#9CA3AF")),
        ("LINEABOVE", (0, 4), (-1, 4), 0.5, colors.HexColor("#9CA3AF")),
        ("FONTNAME", (0, 4), (-1, 4), "Helvetica-Bold"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F9FAFB")]),
    ]))
    story.append(tbl)
    story.append(Spacer(1, 24))
    sr = (net / totals["revenue"] * 100) if totals["revenue"] > 0 else 0
    story.append(Paragraph(f"<b>Transactions:</b> {len(rows)} &nbsp;&nbsp;·&nbsp;&nbsp; <b>Savings rate:</b> {sr:.1f}%", styles["Normal"]))
    story.append(Spacer(1, 6))
    story.append(Paragraph(
        "<i>This statement was generated by Smeagy Ledger. Figures derived from user-imported transactions; "
        "categorization is heuristic and user-adjustable. Suitable for accountant reconciliation.</i>",
        ParagraphStyle("foot", parent=styles["Normal"], fontSize=8, textColor=colors.grey),
    ))

    doc.build(story)
    buf.seek(0)
    fname = f"smeagy-pl-{datetime.now().strftime('%Y%m%d')}.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )
