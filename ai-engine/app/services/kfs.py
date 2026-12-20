from math import floor, isfinite
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple


from .policy import (REPAYMENT_CAP_RATIO as SURPLUS_REPAYMENT_CAP_RATIO,
                     TENURES as SUPPORTED_TENURES, PRODUCT_MINIMUM,
                     ANNUAL_RATE_PCT, PROCESSING_FEE_PCT)


def max_safe_loan_for_tenure(
    net_monthly_surplus: float,
    tenure_days: int,
    annual_rate_pct: float = ANNUAL_RATE_PCT,
    processing_fee_pct: float = PROCESSING_FEE_PCT,
) -> float:
    """Derive maximum safe principal so total repayable <= 80% of net surplus over tenure."""
    if not all(isfinite(v) for v in (net_monthly_surplus, annual_rate_pct, processing_fee_pct)):
        raise ValueError("Financial inputs must be finite")
    if annual_rate_pct < 0 or processing_fee_pct < 0:
        raise ValueError("Pricing must be non-negative")
    if tenure_days not in SUPPORTED_TENURES:
        raise ValueError("Unsupported tenure")
    if net_monthly_surplus <= 0:
        return 0.0
    max_repayable = net_monthly_surplus * (tenure_days / 30.0) * SURPLUS_REPAYMENT_CAP_RATIO
    cost_factor = 1.0 + (processing_fee_pct / 100.0) + (annual_rate_pct / 100.0) * (tenure_days / 365.0)
    return floor(max_repayable / cost_factor * 100) / 100


def select_safe_tenure_and_limit(
    net_monthly_surplus: float,
    annual_rate_pct: float = ANNUAL_RATE_PCT,
    processing_fee_pct: float = PROCESSING_FEE_PCT,
    target_min_loan: Optional[float] = None,
) -> Tuple[int, float]:
    """Select the shortest tenure (30/45/60d) whose 80%-surplus cap supports the merchant."""
    for tenure in SUPPORTED_TENURES:
        cap = max_safe_loan_for_tenure(net_monthly_surplus, tenure, annual_rate_pct, processing_fee_pct)
        if target_min_loan is not None and cap >= max(target_min_loan, PRODUCT_MINIMUM):
            return tenure, float(int(cap // 1000) * 1000)
    cap_60 = max_safe_loan_for_tenure(net_monthly_surplus, 60, annual_rate_pct, processing_fee_pct)
    rounded = float(int(cap_60 // 1000) * 1000)
    return 60, rounded if rounded >= PRODUCT_MINIMUM else 0.0


def solve_daily_irr(principal: float, cashflows: List[float]) -> float:
    """Solve for daily IRR r such that principal = sum(cf_t / (1 + r)^t for t=1..N)."""
    if principal <= 0 or not cashflows or sum(cashflows) <= principal:
        return 0.0

    low, high = 0.0, 0.25  # 25% daily upper bound
    for _ in range(100):
        mid = (low + high) / 2.0
        pv = sum(cf / ((1.0 + mid) ** t) for t, cf in enumerate(cashflows, start=1))
        if pv > principal:
            low = mid
        else:
            high = mid
    return (low + high) / 2.0


def build_kfs_and_schedule(
    sanctioned_amount: float,
    avg_daily_inflow: float,
    net_monthly_surplus: float,
    tenure_days: Optional[int] = None,
    annual_rate_pct: float = ANNUAL_RATE_PCT,
    processing_fee_pct: float = PROCESSING_FEE_PCT,
    start_date: Optional[datetime] = None,
    daily_inflow_series: Optional[List[float]] = None,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """
    Build a Key Facts Statement (KFS) and full projected sales-linked repayment schedule.

    APR convention (IRR method):
    - Cash inflow at t=0: sanctioned_amount (paid to verified supplier)
    - Cash outflows at t=1..N: daily projected repayments summing to (sanctioned + interest + processing_fee)
    - Reports both Effective Annualized APR = ((1 + r_daily)^365 - 1) * 100
      and Nominal Annualized APR = r_daily * 365 * 100.
    """
    now = start_date or datetime.now(timezone.utc)
    if tenure_days is None:
        # Pick shortest tenure where total repayable fits within 80% of surplus over tenure
        chosen_tenure = 60
        for t in SUPPORTED_TENURES:
            if sanctioned_amount <= max_safe_loan_for_tenure(net_monthly_surplus, t, annual_rate_pct, processing_fee_pct):
                chosen_tenure = t
                break
        tenure_days = chosen_tenure

    processing_fee = round(sanctioned_amount * (processing_fee_pct / 100.0), 2)
    total_interest = round(sanctioned_amount * (annual_rate_pct / 100.0) * (tenure_days / 365.0), 2)
    total_repayable = round(sanctioned_amount + total_interest + processing_fee, 2)

    safe_avg_inflow = max(avg_daily_inflow, 1.0)
    daily_deduction_pct = round((total_repayable / (safe_avg_inflow * tenure_days)) * 100.0, 2)

    # Generate full tenure_days projected sales-linked schedule
    schedule: List[Dict[str, Any]] = []
    remaining = total_repayable
    inflow_pattern = daily_inflow_series if daily_inflow_series else [safe_avg_inflow]

    for day_idx in range(1, tenure_days + 1):
        due_date = (now + timedelta(days=day_idx)).strftime("%Y-%m-%d")
        proj_inflow = float(inflow_pattern[(day_idx - 1) % len(inflow_pattern)])
        if day_idx == tenure_days:
            due = round(max(0.0, remaining), 2)
        else:
            raw_due = round(proj_inflow * (daily_deduction_pct / 100.0), 2)
            due = round(min(remaining, max(0.0, raw_due)), 2)
        remaining = round(remaining - due, 2)
        schedule.append(
            {
                "day": day_idx,
                "due_date": due_date,
                "projected_qr_inflow": round(proj_inflow, 2),
                "amount_due": due,
                "channel": "PAYTM_QR_SALES_LINKED",
                "status": "SCHEDULED",
            }
        )

    cashflows = [row["amount_due"] for row in schedule]
    r_daily = solve_daily_irr(sanctioned_amount, cashflows)
    apr_effective_pct = round(((1.0 + r_daily) ** 365 - 1.0) * 100.0, 2)
    apr_nominal_pct = round(r_daily * 365.0 * 100.0, 2)

    surplus_over_tenure = round(net_monthly_surplus * (tenure_days / 30.0), 2)
    surplus_utilization_pct = round((total_repayable / surplus_over_tenure) * 100.0, 1) if surplus_over_tenure > 0 else 100.0

    kfs = {
        "lender_name": "Illustrative KFS — simulated lender",
        "sanctioned_amount": round(sanctioned_amount, 2),
        "tenure_days": tenure_days,
        "interest_rate_annual_pct": annual_rate_pct,
        "processing_fee": processing_fee,
        "total_interest": total_interest,
        "total_repayable": total_repayable,
        "daily_qr_deduction_pct": daily_deduction_pct,
        "avg_daily_qr_deduction": round(total_repayable / tenure_days, 2),
        "apr_pct": apr_effective_pct,
        "apr_effective_pct": apr_effective_pct,
        "apr_nominal_pct": apr_nominal_pct,
        "apr_method": "Illustrative IRR on gross principal with a financed fee",
        "surplus_utilization_pct": surplus_utilization_pct,
        "schedule_note": (
            "Projected sales-linked schedule based on historical daily QR inflow. "
            "Actual daily deductions vary with sales; partial payments and shortfalls are tracked as remaining balance for review."
        ),
        "cooling_off_policy": "Demo payout is released only after merchant acceptance. No regulatory cooling-off implementation is claimed.",
        "grievance_officer": "Nodal Grievance Officer — FinBridge Capital Ltd. (grievance@finbridge-demo.in)",
    }

    return kfs, schedule
