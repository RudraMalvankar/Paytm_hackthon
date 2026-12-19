from datetime import date, timedelta
from db.database import get_connection


def get_merchant_trigger(merchant_id, as_of=None):
    """Generic weekly planning reminder, with no financial data processing."""
    as_of = as_of or date.today()
    conn = get_connection()
    row = conn.execute("SELECT business_name, city FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    conn.close()
    if not row:
        raise ValueError("Merchant not found")
    days = (7 - as_of.weekday()) % 7 or 7
    event = as_of + timedelta(days=days)
    return {
        "merchant_id": merchant_id, "business_name": row["business_name"], "city": row["city"],
        "festival_name": "Weekly restock review", "days_until": days,
        "event_date": event.isoformat(), "expires_at": event.isoformat(),
        "expected_demand_lift_pct": None, "recommended_safe_loan": None,
        "recommended_tenure_days": None, "avg_daily_inflow": None,
        "preset_id": "ramesh_festival", "evidence_type": "calendar_rule",
        "headline": "Review next week's inventory needs",
        "detail": "Weekly planning reminder. Confirm your stock needs and consent before requesting a financing assessment.",
        "is_personalised": False,
    }
