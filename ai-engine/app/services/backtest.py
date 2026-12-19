import random
from typing import Any, Dict, List
from ..models import InvoiceItem
from .kfs import build_kfs_and_schedule, max_safe_loan_for_tenure, select_safe_tenure_and_limit
from .optimiser import optimize_order


def run_synthetic_backtest(seed: int = 42, n_merchants: int = 200) -> Dict[str, Any]:
    """
    Fixed-seed synthetic simulation calling real cashflow/surplus, optimiser, and KFS functions.
    Clearly labeled as a simulation (not live pilot evidence).
    Default definition: cumulative repayment shortfall > 20% of total_repayable after a 20% shock.
    """
    rng = random.Random(seed)

    naive_approved = 0
    naive_defaults = 0
    sb_approved = 0
    sb_defaults = 0
    total_requested = 0.0
    total_saved = 0.0
    aprs: List[float] = []

    for i in range(n_merchants):
        avg_daily = rng.uniform(1800.0, 6200.0)
        cv = rng.uniform(0.08, 0.34)
        haircut = max(0.72, min(0.92, 1.0 - 0.5 * cv))
        retention = avg_daily * 30.0 * haircut * 0.32
        obligations = rng.uniform(7000.0, 22000.0)
        net_surplus = max(0.0, retention - obligations)

        own_funds = rng.uniform(5000.0, 18000.0)
        items = [
            InvoiceItem(id="1", name="Staples", qty=10, unit_price=rng.uniform(1000, 1800), total=0, priority="essential", margin_pct=14),
            InvoiceItem(id="2", name="Oil", qty=5, unit_price=rng.uniform(1500, 2400), total=0, priority="essential", margin_pct=12),
            InvoiceItem(id="3", name="Snacks", qty=10, unit_price=rng.uniform(400, 800), total=0, priority="high_margin", margin_pct=20),
            InvoiceItem(id="4", name="Festival", qty=8, unit_price=rng.uniform(600, 1400), total=0, priority="festival", margin_pct=24),
        ]
        for it in items:
            it.unit_price = round(it.unit_price, 2)
            it.total = round(it.qty * it.unit_price, 2)

        order_total = sum(it.total for it in items)
        requested_loan = max(0.0, order_total - own_funds)
        total_requested += requested_loan

        # Shock scenario: 25% of merchants experience a -20% inflow shock during tenure
        inflow_shock = 0.80 if rng.random() < 0.25 else 1.0
        shocked_surplus = max(0.0, retention * inflow_shock - obligations)

        # 1. Naive full-invoice lender (approves if raw monthly inflow > requested_loan * 1.5)
        if avg_daily * 30.0 > requested_loan * 1.5 and requested_loan > 0:
            naive_approved += 1
            naive_kfs, _ = build_kfs_and_schedule(
                sanctioned_amount=requested_loan,
                avg_daily_inflow=avg_daily,
                net_monthly_surplus=net_surplus,
                tenure_days=60,
            )
            if naive_kfs["total_repayable"] > shocked_surplus * 2.0:
                naive_defaults += 1

        # 2. StockBridge AI (surplus-capped tenure & limit + constrained order optimiser)
        tenure_days, safe_limit = select_safe_tenure_and_limit(net_surplus)
        if net_surplus >= 3500.0:
            opt = optimize_order(items=items, own_funds=own_funds, safe_loan_limit=safe_limit)
            total_saved += opt.savings_amount
            if opt.optimised_loan > 0:
                sb_approved += 1
                sb_kfs, _ = build_kfs_and_schedule(
                    sanctioned_amount=opt.optimised_loan,
                    avg_daily_inflow=avg_daily,
                    net_monthly_surplus=net_surplus,
                    tenure_days=tenure_days,
                )
                aprs.append(sb_kfs["apr_effective_pct"])
                shocked_capacity = shocked_surplus * 2.0
                if sb_kfs["total_repayable"] > shocked_capacity:
                    sb_defaults += 1

    avg_reduction_pct = round((total_saved / total_requested) * 100.0, 1) if total_requested > 0 else 0.0
    naive_approval_pct = round((naive_approved / n_merchants) * 100.0, 1)
    sb_approval_pct = round((sb_approved / n_merchants) * 100.0, 1)
    naive_default_pct = round((naive_defaults / max(naive_approved, 1)) * 100.0, 1)
    sb_default_pct = round((sb_defaults / max(sb_approved, 1)) * 100.0, 1)
    avg_apr = round(sum(aprs) / len(aprs), 2) if aprs else 0.0

    return {
        "is_simulation": True,
        "label": "Synthetic Simulation (Not Live Evidence)",
        "seed": seed,
        "observation_horizon_days": 60,
        "timing_limitation": "Aggregate shortfall measure does not model interim delinquency. Baseline tenure is 60 days; StockBridge uses 30, 45 or 60 days.",
        "merchants_simulated": n_merchants,
        "assumptions": {
            "surplus_repayment_cap": "80% of net surplus over tenure",
            "shock_scenario": "25% of merchants experience a -20% daily QR inflow shock",
            "default_definition": "Total repayable exceeds shocked surplus over a common 60-day observation horizon",
        },
        "naive_lending": {
            "approved_count": naive_approved,
            "shortfall_count": naive_defaults,
            "declined_count": n_merchants - naive_approved,
            "approval_rate_pct": naive_approval_pct,
            "simulated_default_rate_pct": naive_default_pct,
        },
        "stockbridge_lending": {
            "approved_count": sb_approved,
            "shortfall_count": sb_defaults,
            "declined_count": n_merchants - sb_approved,
            "approval_rate_pct": sb_approval_pct,
            "simulated_default_rate_pct": sb_default_pct,
            "avg_borrowing_reduction_pct": avg_reduction_pct,
            "total_excess_debt_avoided_inr": round(total_saved, 2),
            "avg_effective_apr_pct": avg_apr,
        },
    }
