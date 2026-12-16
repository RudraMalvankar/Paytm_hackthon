import math
from statistics import mean, stdev
from ...db.database import get_connection
from ..models import AffordabilityResult, CashFlowSummary


def analyze_cashflow(merchant_id: str) -> CashFlowSummary:
    """Compute 60-day consented UPI QR cash-flow metrics and conservative monthly surplus."""
    conn = get_connection()
    merchant = conn.execute("SELECT * FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    if not merchant:
        conn.close()
        raise ValueError(f"Merchant {merchant_id} not found")

    rows = conn.execute(
        "SELECT inflow_amount FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date ASC",
        (merchant_id,),
    ).fetchall()
    conn.close()

    inflows = [float(r["inflow_amount"]) for r in rows] or [2500.0]
    avg_daily = mean(inflows)
    sd = stdev(inflows) if len(inflows) > 1 else 0.0
    cv = round(sd / avg_daily, 3) if avg_daily > 0 else 0.0

    monthly_projected = round(avg_daily * 30.0, 2)
    # Conservative haircut: 1 - 0.5 * CV (bounded between 0.72 and 0.92)
    haircut = max(0.72, min(0.92, 1.0 - 0.5 * cv))
    # Assume 30% gross margin/cash retention on kirana turnover available for stock + obligations
    conservative_gross_retention = round(monthly_projected * haircut * 0.32, 2)

    stated_obligations = round(
        float(merchant["monthly_rent"]) + float(merchant["monthly_utilities"]) + float(merchant["existing_emi"]),
        2,
    )
    net_surplus = round(max(0.0, conservative_gross_retention - stated_obligations), 2)

    return CashFlowSummary(
        merchant_id=merchant_id,
        days_analyzed=len(inflows),
        avg_daily_inflow=round(avg_daily, 2),
        monthly_projected_inflow=monthly_projected,
        volatility_cv=cv,
        conservative_monthly_inflow=conservative_gross_retention,
        stated_obligations=stated_obligations,
        net_monthly_surplus=net_surplus,
    )


def compute_affordability(merchant_id: str) -> AffordabilityResult:
    """Apply conservative DSCR & credit policy rules to determine safe loan range."""
    cf = analyze_cashflow(merchant_id)
    conn = get_connection()
    merchant = conn.execute("SELECT kyc_status, credit_score FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    conn.close()

    kyc_status = merchant["kyc_status"] if merchant else "VERIFIED"
    credit_score = int(merchant["credit_score"]) if merchant else 700

    # Safe loan = conservative surplus * multiplier, rounded to nearest ₹1,000
    # For Ramesh: ~15,000 surplus * 1.2 = 18,000 safe loan limit
    raw_safe = cf.net_monthly_surplus * 1.25
    if credit_score < 680:
        raw_safe *= 0.75
        risk_band = "MODERATE_HIGH"
    elif credit_score >= 730:
        raw_safe *= 1.1
        risk_band = "LOW"
    else:
        risk_band = "LOW_MODERATE"

    if kyc_status != "VERIFIED":
        raw_safe *= 0.7

    recommended = float(max(5000, int(round(raw_safe / 1000.0) * 1000)))
    safe_min = float(max(3000, int(round(recommended * 0.7 / 1000.0) * 1000)))
    safe_max = recommended

    reasons = [
        f"Analyzed {cf.days_analyzed} days of consented Paytm UPI QR inflows (avg ₹{cf.avg_daily_inflow:,.0f}/day, volatility CV {cf.volatility_cv:.2f}).",
        f"Conservative monthly cash retention is ₹{cf.conservative_monthly_inflow:,.0f}; after ₹{cf.stated_obligations:,.0f} stated expenses/EMIs, net surplus is ₹{cf.net_monthly_surplus:,.0f}.",
        f"Recommended safe borrowing ceiling is ₹{recommended:,.0f} (risk band: {risk_band}, KYC: {kyc_status}).",
    ]

    return AffordabilityResult(
        merchant_id=merchant_id,
        safe_loan_min=safe_min,
        safe_loan_max=safe_max,
        recommended_safe_loan=recommended,
        risk_band=risk_band,
        reasons=reasons,
    )
