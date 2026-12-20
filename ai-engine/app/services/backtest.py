from functools import lru_cache
import random
from typing import Any, Dict, List
from ..models import InvoiceItem
from .kfs import build_kfs_and_schedule, select_safe_tenure_and_limit
from .optimiser import optimize_order
from .policy import MAX_HAIRCUT, MIN_HAIRCUT, RETENTION_RATIO


def _simulate_cohort(seed: int, n_merchants: int, shock_drop_pct: float) -> Dict[str, Any]:
    """Run one stress-test cohort with a fixed shock drop % using identical default rules for both policies."""
    rng = random.Random(seed)
    shock_factor = max(0.0, 1.0 - shock_drop_pct / 100.0)

    baseline_approved = 0
    baseline_shortfalls = 0
    sb_approved = 0
    sb_shortfalls = 0
    newly_reachable = 0
    total_requested = 0.0
    total_saved = 0.0
    aprs: List[float] = []

    for _ in range(n_merchants):
        avg_daily = rng.uniform(1800.0, 6200.0)
        cv = rng.uniform(0.08, 0.34)
        haircut = max(MIN_HAIRCUT, min(MAX_HAIRCUT, 1.0 - 0.5 * cv))
        retention = avg_daily * 30.0 * haircut * RETENTION_RATIO
        obligations = rng.uniform(7000.0, 22000.0)
        net_surplus = max(0.0, retention - obligations)

        own_funds = rng.uniform(5000.0, 18000.0)
        items = [
            InvoiceItem(id="1", name="Staples", qty=10, unit_price=round(rng.uniform(1000, 1800), 2), total=0, priority="essential", margin_pct=14),
            InvoiceItem(id="2", name="Oil", qty=5, unit_price=round(rng.uniform(1500, 2400), 2), total=0, priority="essential", margin_pct=12),
            InvoiceItem(id="3", name="Snacks", qty=10, unit_price=round(rng.uniform(400, 800), 2), total=0, priority="high_margin", margin_pct=20),
            InvoiceItem(id="4", name="Festival", qty=8, unit_price=round(rng.uniform(600, 1400), 2), total=0, priority="festival", margin_pct=24),
        ]
        for it in items:
            it.total = round(it.qty * it.unit_price, 2)

        order_total = sum(it.total for it in items)
        requested_loan = max(0.0, order_total - own_funds)
        total_requested += requested_loan

        # Apply identical shock to both policies
        shocked_monthly_surplus = max(0.0, retention * shock_factor - obligations)

        # Baseline: realistic turnover-based lender capping loan at <= 50% of monthly QR inflow (60d tenure)
        baseline_took = False
        if requested_loan > 0 and requested_loan <= avg_daily * 30.0 * 0.50:
            baseline_took = True
            baseline_approved += 1
            b_kfs, _ = build_kfs_and_schedule(
                sanctioned_amount=requested_loan,
                avg_daily_inflow=avg_daily,
                net_monthly_surplus=net_surplus,
                tenure_days=60,
            )
            if b_kfs["total_repayable"] > shocked_monthly_surplus * (60.0 / 30.0):
                baseline_shortfalls += 1

        # StockBridge: 80% net-surplus cap + constrained order optimiser
        tenure_days, safe_limit = select_safe_tenure_and_limit(net_surplus)
        if safe_limit > 0:
            opt = optimize_order(items=items, own_funds=own_funds, safe_loan_limit=safe_limit)
            total_saved += opt.savings_amount
            if opt.optimised_loan > 0:
                sb_approved += 1
                if not baseline_took:
                    newly_reachable += 1
                sb_kfs, _ = build_kfs_and_schedule(
                    sanctioned_amount=opt.optimised_loan,
                    avg_daily_inflow=avg_daily,
                    net_monthly_surplus=net_surplus,
                    tenure_days=tenure_days,
                )
                aprs.append(sb_kfs["apr_effective_pct"])
                if sb_kfs["total_repayable"] > shocked_monthly_surplus * (tenure_days / 30.0):
                    sb_shortfalls += 1

    return {
        "shock_drop_pct": shock_drop_pct,
        "baseline_approval_pct": round((baseline_approved / n_merchants) * 100.0, 1),
        "baseline_shortfall_pct": round((baseline_shortfalls / max(baseline_approved, 1)) * 100.0, 1),
        "stockbridge_approval_pct": round((sb_approved / n_merchants) * 100.0, 1),
        "stockbridge_shortfall_pct": round((sb_shortfalls / max(sb_approved, 1)) * 100.0, 1),
        "newly_reachable_pct": round((newly_reachable / n_merchants) * 100.0, 1),
        "avg_borrowing_reduction_pct": round((total_saved / total_requested) * 100.0, 1) if total_requested > 0 else 0.0,
        "avg_effective_apr_pct": round(sum(aprs) / len(aprs), 2) if aprs else 0.0,
    }


@lru_cache(maxsize=8)
def run_synthetic_backtest(seed: int = 42, n_merchants: int = 200) -> Dict[str, Any]:
    """
    Fixed-seed synthetic policy stress test across 10%, 20%, 30%, and 40% QR inflow shocks.
    Clearly labeled as a synthetic simulation (not live pilot evidence).
    """
    stress_grid = [_simulate_cohort(seed=seed, n_merchants=n_merchants, shock_drop_pct=s) for s in (10, 20, 30, 40)]
    primary_20 = stress_grid[1]  # 20% shock headline

    return {
        "is_simulation": True,
        "label": "Synthetic Policy Stress Test (Not Live Evidence)",
        "seed": seed,
        "observation_horizon_days": 60,
        "merchants_simulated": n_merchants,
        "assumptions": {
            "baseline_policy": "Turnover lender capping loan at <= 50% of monthly QR inflow (60d)",
            "stockbridge_policy": "80% net-surplus cap + constrained order optimiser (30/45/60d)",
            "shock_scenario": "Uniform QR inflow drop tested at 10%, 20%, 30%, and 40%",
            "default_definition": "Total repayable exceeds shocked net surplus over the loan's tenure",
        },
        "stress_grid": stress_grid,
        "naive_lending": {
            "approval_rate_pct": primary_20["baseline_approval_pct"],
            "simulated_default_rate_pct": primary_20["baseline_shortfall_pct"],
        },
        "stockbridge_lending": {
            "approval_rate_pct": primary_20["stockbridge_approval_pct"],
            "simulated_default_rate_pct": primary_20["stockbridge_shortfall_pct"],
            "newly_reachable_pct": primary_20["newly_reachable_pct"],
            "avg_borrowing_reduction_pct": primary_20["avg_borrowing_reduction_pct"],
            "avg_effective_apr_pct": primary_20["avg_effective_apr_pct"],
        },
    }
