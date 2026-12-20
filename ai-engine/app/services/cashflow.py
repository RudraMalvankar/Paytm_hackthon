from math import isfinite
from datetime import date, timedelta
from statistics import mean, stdev
from db.database import get_connection
from ..models import AffordabilityResult, CashFlowSummary
from .consent import require_consent
from .policy import RETENTION_RATIO, MIN_HAIRCUT, MAX_HAIRCUT, MIN_OBSERVED_DAYS
from .kfs import SURPLUS_REPAYMENT_CAP_RATIO, select_safe_tenure_and_limit


def analyze_cashflow(merchant_id: str, as_of: date | None = None) -> CashFlowSummary:
    """Compute 60-day consented UPI QR cash-flow metrics and conservative monthly surplus."""
    require_consent(merchant_id)
    conn = get_connection()
    merchant = conn.execute("SELECT * FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    if not merchant:
        conn.close()
        raise ValueError(f"Merchant {merchant_id} not found")

    as_of = as_of or date.today()
    rows = conn.execute(
        "SELECT tx_date, inflow_amount FROM qr_transactions WHERE merchant_id = ? AND tx_date >= ? AND tx_date < ? ORDER BY tx_date ASC",
        (merchant_id, (as_of - timedelta(days=60)).isoformat(), as_of.isoformat()),
    ).fetchall()
    conn.close()

    observations = {}
    for row in rows:
        amount = float(row["inflow_amount"])
        if not isfinite(amount) or amount < 0 or row["tx_date"] in observations:
            raise ValueError("Invalid or duplicate daily cash-flow observation")
        observations[row["tx_date"]] = amount
    inflows = list(observations.values())
    avg_daily = mean(inflows) if inflows else 0.0
    sd = stdev(inflows) if len(inflows) > 1 else 0.0
    cv = round(sd / avg_daily, 3) if avg_daily > 0 else 0.0

    monthly_projected = round(avg_daily * 30.0, 2)
    # Conservative haircut: 1 - 0.5 * CV (bounded between 0.72 and 0.92)
    haircut = max(MIN_HAIRCUT, min(MAX_HAIRCUT, 1.0 - 0.5 * cv))
    # Assume 30% gross margin/cash retention on kirana turnover available for stock + obligations
    conservative_gross_retention = round(monthly_projected * haircut * RETENTION_RATIO, 2)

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
    closed_row = conn.execute(
        "SELECT COUNT(*) AS cnt FROM credit_applications WHERE merchant_id = ? AND status = 'CLOSED'",
        (merchant_id,),
    ).fetchone()
    conn.close()

    kyc_status = merchant["kyc_status"] if merchant else "UNKNOWN"
    closed_cycles = int(closed_row["cnt"]) if closed_row else 0

    # Primary signal: consented QR cash-flow surplus & volatility CV (not credit bureau score)
    tenure_days, recommended = select_safe_tenure_and_limit(cf.net_monthly_surplus)
    graduation_bonus_pct = 0
    if closed_cycles > 0 and recommended > 0 and kyc_status == "VERIFIED":
        graduation_bonus_pct = min(10, closed_cycles * 5)
        graduated_raw = recommended * (1.0 + graduation_bonus_pct / 100.0)
        # Keep total repayable strictly <= 85% of net surplus over tenure even after graduation
        max_graduated = max_safe_loan_for_tenure(cf.net_monthly_surplus, tenure_days) * (0.85 / SURPLUS_REPAYMENT_CAP_RATIO)
        recommended = float(int(min(graduated_raw, max_graduated) // 1000) * 1000)

    if kyc_status != "VERIFIED":
        recommended = 0.0
        risk_band = "MODERATE_HIGH"
    elif cf.volatility_cv > 0.25:
        risk_band = "LOW_MODERATE"
    else:
        risk_band = "LOW"

    status = "ELIGIBLE_FOR_REVIEW"
    if cf.days_analyzed < MIN_OBSERVED_DAYS:
        status = "INSUFFICIENT_DATA"
    elif kyc_status != "VERIFIED":
        status = "KYC_REVIEW_REQUIRED"
    elif cf.net_monthly_surplus <= 0:
        status = "INSUFFICIENT_CASHFLOW"
    elif recommended == 0:
        status = "BELOW_PRODUCT_MINIMUM"
    if status != "ELIGIBLE_FOR_REVIEW":
        recommended = 0.0
    safe_min = min(recommended, float(int((recommended * 0.7) // 1000) * 1000))
    safe_max = recommended
    projected_total_repay = recommended * (1.0 + 0.01 + 0.18 * (tenure_days / 365.0))
    projected_daily_pct = round((projected_total_repay / (max(cf.avg_daily_inflow, 1.0) * tenure_days)) * 100.0, 2)

    reasons = [
        f"Analyzed {cf.days_analyzed} days of consented Paytm UPI QR inflows (avg ₹{cf.avg_daily_inflow:,.0f}/day, volatility CV {cf.volatility_cv:.2f}).",
        f"Conservative monthly retention is ₹{cf.conservative_monthly_inflow:,.0f}; after ₹{cf.stated_obligations:,.0f} stated obligations, net surplus is ₹{cf.net_monthly_surplus:,.0f}/mo.",
        f"Capping total repayment at ≤{int(SURPLUS_REPAYMENT_CAP_RATIO * 100)}% of net surplus over {tenure_days} days yields a safe ceiling of ₹{recommended:,.0f} (~{projected_daily_pct}% projected daily QR deduction, KYC: {kyc_status}).",
    ]
    if graduation_bonus_pct > 0:
        reasons.append(f"Graduation bonus: +{graduation_bonus_pct}% limit headroom unlocked from {closed_cycles} completed on-time cycle(s).")

    return AffordabilityResult(
        merchant_id=merchant_id,
        safe_loan_min=safe_min,
        safe_loan_max=safe_max,
        recommended_safe_loan=recommended,
        recommended_tenure_days=tenure_days,
        projected_daily_deduction_pct=projected_daily_pct,
        risk_band=risk_band,
        eligibility_status=status,
        reasons=reasons,
    )
