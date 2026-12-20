from datetime import date, timedelta
from typing import Any, Dict, Optional
from db.database import get_connection
from .cashflow import analyze_cashflow, compute_affordability
from .consent import latest_consent


# Verified 2027 Indian & Maharashtra Kirana festival calendar
FESTIVAL_CALENDAR = [
    {
        "date": date(2027, 1, 15),
        "festival_name": "Makar Sankranti",
        "preset_id": "ramesh_festival",
        "detail": "Upcoming Maharashtra kirana restock window (til-gul, jaggery, staples, dry fruits).",
    },
    {
        "date": date(2027, 1, 26),
        "festival_name": "Republic Day Long Weekend",
        "preset_id": "kirana_weekly",
        "detail": "Long-weekend FMCG, snacks, and beverage restock window.",
    },
    {
        "date": date(2027, 3, 22),
        "festival_name": "Holi Festive Restock",
        "preset_id": "ramesh_festival",
        "detail": "Upcoming Holi demand window for sweets, oil, snacks, and dry fruits.",
    },
    {
        "date": date(2027, 4, 7),
        "festival_name": "Gudi Padwa (Maharashtra New Year)",
        "preset_id": "ramesh_festival",
        "detail": "Upcoming Gudi Padwa restock window for staples, oil, and festive packs.",
    },
]


def _next_calendar_event(as_of: date) -> Dict[str, Any]:
    for ev in FESTIVAL_CALENDAR:
        if ev["date"] >= as_of:
            return ev
    days = (7 - as_of.weekday()) % 7 or 7
    return {
        "date": as_of + timedelta(days=days),
        "festival_name": "Weekly Restock Review",
        "preset_id": "ramesh_festival",
        "detail": "Scheduled weekly kirana inventory review.",
    }


def _compute_recent_sales_trend_pct(merchant_id: str) -> Optional[float]:
    """Compare recent 7-day avg daily QR inflow vs prior 28-day avg daily QR inflow."""
    conn = get_connection()
    rows = conn.execute(
        "SELECT inflow_amount FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date DESC LIMIT 35",
        (merchant_id,),
    ).fetchall()
    conn.close()
    if len(rows) < 21:
        return None
    amounts = [float(r["inflow_amount"]) for r in rows]
    recent_7 = sum(amounts[:7]) / 7.0
    prior = amounts[7:]
    prior_avg = sum(prior) / len(prior)
    if prior_avg <= 0:
        return None
    return round(((recent_7 - prior_avg) / prior_avg) * 100.0, 1)


def get_merchant_trigger(merchant_id: str, as_of: Optional[date] = None) -> Dict[str, Any]:
    """
    Date-aware upcoming festival trigger.
    Respects DPDP consent: never processes or leaks QR inflows before explicit consent.
    """
    as_of = as_of or date.today()
    conn = get_connection()
    row = conn.execute("SELECT business_name, city FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    conn.close()
    if not row:
        raise ValueError("Merchant not found")

    ev = _next_calendar_event(as_of)
    days_until = max(0, (ev["date"] - as_of).days)
    consent_rec = latest_consent(merchant_id)
    consented = bool(consent_rec and consent_rec["granted"])

    if not consented:
        return {
            "merchant_id": merchant_id,
            "business_name": row["business_name"],
            "city": row["city"],
            "festival_name": ev["festival_name"],
            "days_until": days_until,
            "event_date": ev["date"].isoformat(),
            "expires_at": ev["date"].isoformat(),
            "expected_demand_lift_pct": None,
            "recommended_safe_loan": None,
            "recommended_tenure_days": None,
            "avg_daily_inflow": None,
            "preset_id": ev["preset_id"],
            "evidence_type": "calendar_rule",
            "headline": f"{ev['festival_name']} in {days_until} days — plan your safe restock early.",
            "detail": f"{ev['detail']} Grant QR consent in Step 2 to size a surplus-safe credit limit.",
            "is_personalised": False,
        }

    trend_pct = _compute_recent_sales_trend_pct(merchant_id)
    cf = analyze_cashflow(merchant_id)
    aff = compute_affordability(merchant_id)
    trend_note = (
        f"Your last 7d QR inflows are {trend_pct:+.1f}% vs. prior 28d."
        if trend_pct is not None
        else "Based on your consented 60-day Paytm QR cash flow."
    )

    return {
        "merchant_id": merchant_id,
        "business_name": row["business_name"],
        "city": row["city"],
        "festival_name": ev["festival_name"],
        "days_until": days_until,
        "event_date": ev["date"].isoformat(),
        "expires_at": ev["date"].isoformat(),
        "expected_demand_lift_pct": trend_pct,
        "recommended_safe_loan": aff.recommended_safe_loan if aff.eligible else 0.0,
        "recommended_tenure_days": aff.recommended_tenure_days,
        "avg_daily_inflow": cf.avg_daily_inflow,
        "preset_id": ev["preset_id"],
        "evidence_type": "consented_qr_trend",
        "headline": f"{ev['festival_name']} in {days_until} days — safe restock plan ready.",
        "detail": f"{ev['detail']} {trend_note}",
        "is_personalised": True,
    }
