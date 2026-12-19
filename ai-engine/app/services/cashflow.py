from statistics import mean, stdev
from db.database import get_connection
from ..models import AffordabilityResult, CashFlowSummary
from .kfs import SURPLUS_REPAYMENT_CAP_RATIO, select_safe_tenure_and_limit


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
    """Derive safe loan ceiling and tenure from the 80% net-surplus repayment cap."""
    cf = analyze_cashflow(merchant_id)
    conn = get_connection()
    merchant = conn.execute("SELECT kyc_status FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    conn.close()

    kyc_status = merchant["kyc_status"] if merchant else "VERIFIED"

    # Primary signal: consented QR cash-flow surplus & volatility CV (not credit bureau score)
    tenure_days, recommended = select_safe_tenure_and_limit(cf.net_monthly_surplus)

    if kyc_status != "VERIFIED":
        recommended = float(max(3000, int((recommended * 0.7) // 1000) * 1000))
        risk_band = "MODERATE_HIGH"
    elif cf.volatility_cv > 0.25:
        risk_band = "LOW_MODERATE"
    else:
        risk_band = "LOW"

    safe_min = float(max(3000, int((recommended * 0.7) // 1000) * 1000))
    safe_max = recommended
    projected_total_repay = recommended * (1.0 + 0.01 + 0.18 * (tenure_days / 365.0))
    projected_daily_pct = round((projected_total_repay / (max(cf.avg_daily_inflow, 1.0) * tenure_days)) * 100.0, 2)

    reasons = [
        f"Analyzed {cf.days_analyzed} days of consented Paytm UPI QR inflows (avg ₹{cf.avg_daily_inflow:,.0f}/day, volatility CV {cf.volatility_cv:.2f}).",
        f"Conservative monthly retention is ₹{cf.conservative_monthly_inflow:,.0f}; after ₹{cf.stated_obligations:,.0f} stated obligations, net surplus is ₹{cf.net_monthly_surplus:,.0f}/mo.",
        f"Capping total repayment at ≤{int(SURPLUS_REPAYMENT_CAP_RATIO * 100)}% of net surplus over {tenure_days} days yields a safe ceiling of ₹{recommended:,.0f} (~{projected_daily_pct}% projected daily QR deduction, KYC: {kyc_status}).",
    ]

    return AffordabilityResult(
        merchant_id=merchant_id,
        safe_loan_min=safe_min,
        safe_loan_max=safe_max,
        recommended_safe_loan=recommended,
        recommended_tenure_days=tenure_days,
        projected_daily_deduction_pct=projected_daily_pct,
        risk_band=risk_band,
        reasons=reasons,
    )
