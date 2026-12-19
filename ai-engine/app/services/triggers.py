from typing import Any, Dict
from db.database import get_connection
from .cashflow import analyze_cashflow, compute_affordability


FESTIVAL_TRIGGERS = {
    "Kirana & Grocery": {
        "festival_name": "Diwali Festive Restock",
        "days_until": 21,
        "demand_lift_pct": 38,
        "preset_id": "ramesh_festival",
        "headline": "Diwali in 3 weeks — here's a safe restock plan.",
        "detail": "Historical kirana staples & dry-fruit demand rises ~38% before Diwali. Pre-book high-margin essentials within your surplus-safe limit.",
    },
    "Grocery & Household": {
        "festival_name": "Ganeshotsav & Festive Surge",
        "days_until": 18,
        "demand_lift_pct": 32,
        "preset_id": "ramesh_festival",
        "headline": "Festive season in 3 weeks — safe inventory restock ready.",
        "detail": "Packaged snacks, oil, and household goods see ~32% higher turnover. Restock selectively without over-borrowing.",
    },
    "Dairy & Bakery": {
        "festival_name": "Weekend & Festive Dairy Peak",
        "days_until": 14,
        "demand_lift_pct": 24,
        "preset_id": "kirana_weekly",
        "headline": "Festive dairy & bakery demand peak in 2 weeks.",
        "detail": "Expected +24% demand in milk, sweets, and packaged bakery. Keep borrowing capped to your 60-day surplus.",
    },
}


def get_merchant_trigger(merchant_id: str) -> Dict[str, Any]:
    """Return the 'right moment' seasonal/festival restock trigger for a merchant."""
    conn = get_connection()
    row = conn.execute("SELECT id, name, business_name, category, city FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    conn.close()
    if not row:
        raise ValueError(f"Merchant {merchant_id} not found")

    cf = analyze_cashflow(merchant_id)
    aff = compute_affordability(merchant_id)
    tmpl = FESTIVAL_TRIGGERS.get(row["category"], FESTIVAL_TRIGGERS["Kirana & Grocery"])

    return {
        "merchant_id": merchant_id,
        "business_name": row["business_name"],
        "city": row["city"],
        "festival_name": tmpl["festival_name"],
        "days_until": tmpl["days_until"],
        "expected_demand_lift_pct": tmpl["demand_lift_pct"],
        "recommended_safe_loan": aff.recommended_safe_loan,
        "recommended_tenure_days": aff.recommended_tenure_days,
        "avg_daily_inflow": cf.avg_daily_inflow,
        "preset_id": tmpl["preset_id"],
        "headline": tmpl["headline"],
        "detail": tmpl["detail"],
    }
