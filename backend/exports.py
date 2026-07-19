"""
Export endpoints (CSV + PDF) - gated behind Pro subscription.
Also exposes a reusable `build_pl_pdf` for emailing.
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


async def require_pro(request: Request):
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


async def build_pl_pdf(user: dict, from_: Optional[str], to: Optional[str]) -> bytes:
    """Generate P&L PDF bytes for a user (reusable by exports + email).
    If period spans 1+ full year, prepend a year-over-year summary cover page.
    """
    q = {"user_id": user["user_id"], **_date_filter(from_, to)}
    rows = await _db.transactions.find(q, {"_id": 0}).to_list(length=100000)

    totals = {c: 0.0 for c in CATEGORIES}
    yearly: dict[str, dict] = {}
    for d in rows:
        amt = abs(decrypt_float(d.get("amount_enc")) or 0.0)
        cat = d.get("category", "uncategorized")
        totals[cat if cat in totals else "uncategorized"] += amt
        year = (d.get("date") or "")[:4]
        if year:
            y = yearly.setdefault(year, {c: 0.0 for c in CATEGORIES})
            y[cat if cat in y else "uncategorized"] += amt
    net = (totals["income"]
           - totals["essentials"] - totals["lifestyle"]
           - totals.get("debt_service", 0) - totals.get("taxes", 0)
           - totals.get("business", 0))

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=LETTER, topMargin=0.6 * inch, bottomMargin=0.6 * inch)
    styles = getSampleStyleSheet()
    h_style = ParagraphStyle("h", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=22, spaceAfter=4)
    cover_h = ParagraphStyle("ch", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=28, spaceAfter=8)
    sub_style = ParagraphStyle("s", parent=styles["Normal"], fontName="Helvetica", fontSize=10, textColor=colors.grey, spaceAfter=18)
    label_style = ParagraphStyle("l", parent=styles["Normal"], fontName="Helvetica", fontSize=9, textColor=colors.grey, spaceAfter=2)
    section_h = ParagraphStyle("sh", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=14, spaceAfter=8, spaceBefore=12)

    period = f"{from_ or '—'}  to  {to or '—'}" if (from_ or to) else "All time"

    def fmt(n):
        return f"${n:,.2f}"

    from reportlab.platypus import PageBreak
    story = []

    # ---- Cover page (YoY summary) - only if 2+ years of data ----
    if len(yearly) >= 2:
        story.append(Paragraph("SMEAGY LEDGER", label_style))
        story.append(Paragraph("Year-over-Year Summary", cover_h))
        story.append(Paragraph(
            f"Period: {period} &nbsp;&nbsp;·&nbsp;&nbsp; "
            f"Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} &nbsp;&nbsp;·&nbsp;&nbsp; "
            f"User: {user['email']}", sub_style))

        years_sorted = sorted(yearly.keys())
        yoy_rows = [["Line Item"] + years_sorted + ["YoY Δ"]]
        for line_key, line_label in [
            ("income", "Income"),
            ("essentials", "Essentials"),
            ("lifestyle", "Lifestyle"),
            ("debt_service", "Debt Service"),
            ("savings_investments", "Savings & Investments"),
        ]:
            row = [line_label] + [fmt(yearly[y][line_key]) for y in years_sorted]
            if len(years_sorted) >= 2:
                first, last = yearly[years_sorted[0]][line_key], yearly[years_sorted[-1]][line_key]
                if first > 0:
                    delta_pct = (last - first) / first * 100
                    row.append(f"{delta_pct:+.1f}%")
                else:
                    row.append("—")
            else:
                row.append("—")
            yoy_rows.append(row)
        # Net income row
        net_row = ["Net Income"]
        nets = []
        for y in years_sorted:
            n = yearly[y]["income"] - yearly[y]["essentials"] - yearly[y]["lifestyle"] - yearly[y].get("debt_service", 0) - yearly[y].get("taxes", 0) - yearly[y].get("business", 0)
            nets.append(n)
            net_row.append(fmt(n))
        if len(nets) >= 2 and nets[0] != 0:
            net_row.append(f"{(nets[-1] - nets[0]) / abs(nets[0]) * 100:+.1f}%")
        else:
            net_row.append("—")
        yoy_rows.append(net_row)

        col_widths = [2.0 * inch] + [(5.5 / len(years_sorted)) * inch for _ in years_sorted] + [0.9 * inch]
        yoy_tbl = Table(yoy_rows, colWidths=col_widths)
        yoy_tbl.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 10),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F3F4F6")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#4B5563")),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ("LINEBELOW", (0, 0), (-1, 0), 1, colors.HexColor("#111827")),
            ("LINEABOVE", (0, -1), (-1, -1), 0.5, colors.HexColor("#9CA3AF")),
            ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 8),
            ("ROWBACKGROUNDS", (0, 1), (-1, -2), [colors.white, colors.HexColor("#F9FAFB")]),
        ]))
        story.append(yoy_tbl)
        story.append(Spacer(1, 24))
        story.append(Paragraph(
            f"<b>Total Transactions:</b> {len(rows)} across {len(yearly)} year(s)",
            styles["Normal"],
        ))
        story.append(PageBreak())

    # ---- Main statement page ----
    story.append(Paragraph("SMEAGY LEDGER", label_style))
    story.append(Paragraph("Household P&amp;L Statement", h_style))
    story.append(Paragraph(
        f"Period: {period} &nbsp;&nbsp;·&nbsp;&nbsp; "
        f"Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} &nbsp;&nbsp;·&nbsp;&nbsp; "
        f"User: {user['email']}", sub_style))

    table_data = [
        ["Line Item", "Amount", "Classification"],
        ["Income", fmt(totals["income"]), "Income"],
        ["Essentials", f"({fmt(totals['essentials'])})", "Essentials"],
        ["Lifestyle", f"({fmt(totals['lifestyle'])})", "Lifestyle"],
        ["Debt Service", f"({fmt(totals.get('debt_service', 0))})", "Debt"],
        ["Taxes", f"({fmt(totals.get('taxes', 0))})", "Taxes"],
        ["Business Expenses", f"({fmt(totals.get('business', 0))})", "Business"],
        ["Net Income", fmt(net), "—"],
        ["Savings & Investments", fmt(totals["savings_investments"]), "Savings"],
        ["Transfers", fmt(totals.get("transfers", 0)), "Neutral"],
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
        # Net Income is now at row 6 (Income, Essentials, Lifestyle, Debt, Taxes, Business, Net)
        ("LINEBELOW", (0, 6), (-1, 6), 0.5, colors.HexColor("#9CA3AF")),
        ("LINEABOVE", (0, 7), (-1, 7), 0.5, colors.HexColor("#9CA3AF")),
        ("FONTNAME", (0, 6), (-1, 6), "Helvetica-Bold"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F9FAFB")]),
    ]))
    story.append(tbl)
    story.append(Spacer(1, 24))
    sr = (net / totals["income"] * 100) if totals["income"] > 0 else 0
    story.append(Paragraph(
        f"<b>Transactions:</b> {len(rows)} &nbsp;&nbsp;·&nbsp;&nbsp; <b>Savings rate:</b> {sr:.1f}%",
        styles["Normal"],
    ))
    story.append(Spacer(1, 6))
    story.append(Paragraph(
        "<i>This statement was generated by Smeagy Ledger. Figures derived from user-imported transactions; "
        "categorization is heuristic and user-adjustable. Suitable for accountant reconciliation.</i>",
        ParagraphStyle("foot", parent=styles["Normal"], fontSize=8, textColor=colors.grey),
    ))

    doc.build(story)
    buf.seek(0)
    return buf.getvalue()


@router.get("/transactions.csv")
async def export_csv(
    request: Request,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
):
    user = await require_pro(request)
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
    user = await require_pro(request)
    data = await build_pl_pdf(user, from_, to)
    fname = f"smeagy-pl-{datetime.now().strftime('%Y%m%d')}.pdf"
    return StreamingResponse(
        io.BytesIO(data),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )

