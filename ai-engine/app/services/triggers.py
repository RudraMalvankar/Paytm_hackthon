from datetime import date, timedelta
from typing import Any, Dict, Optional
from db.database import get_connection
from .cache import summary
from datetime import datetime,timezone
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

    opportunity = None
    if consented:
        conn = get_connection()
        try:
            opportunity = conn.execute("""SELECT o.id,o.version,o.expires_at FROM credit_opportunities o
                JOIN consent_records c ON c.merchant_id=o.merchant_id AND c.id=o.consent_version
                WHERE o.merchant_id=? AND o.status='READY' AND o.expires_at>? AND c.id=?
                AND NOT EXISTS(SELECT 1 FROM credit_applications a WHERE a.merchant_id=o.merchant_id
                    AND a.status NOT IN ('REJECTED','CLOSED','EXPIRED','CANCELLED'))
                ORDER BY o.expires_at DESC LIMIT 1""",(merchant_id,datetime.now(timezone.utc).isoformat(),consent_rec["id"])).fetchone()
            if opportunity:
                def load():
                    result=conn.execute("SELECT evidence FROM credit_opportunities WHERE id=? AND version=? AND status='READY'",
                        (opportunity["id"],opportunity["version"])).fetchone()
                    import json
                    return json.loads(result["evidence"]) if result else {}
                evidence=summary(f"sb:v1:{merchant_id}:{consent_rec['id']}:{opportunity['id']}:{opportunity['version']}",load)
                if evidence and latest_consent(merchant_id)["id"]==consent_rec["id"]:
                    return {**evidence,"merchant_id":merchant_id,"business_name":row["business_name"],"city":row["city"],
                        "opportunity_id":opportunity["id"],"evidence_type":"stream_profile","is_personalised":True,
                        "headline":"Review your business financing need","detail":". ".join(evidence["reasons"]),
                        "expires_at":opportunity["expires_at"],"festival_name":ev["festival_name"],"days_until":days_until,
                        "event_date":ev["date"].isoformat(),"preset_id":ev["preset_id"],"expected_demand_lift_pct":None}
        finally:
            conn.close()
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
            "detail": f"{ev['detail']}",
            "is_personalised": False,
        }

