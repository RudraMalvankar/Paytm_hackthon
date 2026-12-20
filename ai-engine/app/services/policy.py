"""Versioned, illustrative assumptions for the local lending demonstration."""
POLICY_VERSION = "demo-2026-12-v2"
RETENTION_RATIO = 0.32
MIN_HAIRCUT = 0.72
MAX_HAIRCUT = 0.92
MIN_OBSERVED_DAYS = 45
PRODUCT_MINIMUM = 3000.0
REPAYMENT_CAP_RATIO = 0.80
TENURES = (30, 45, 60)
ANNUAL_RATE_PCT = 18.0
PROCESSING_FEE_PCT = 1.0

# Configurable demonstration policy for a risk-priced add-on. These values are
# illustrative and must be replaced by lender-approved, outcome-calibrated policy.
RISK_ADDON_POLICY_VERSION = "demo-risk-addon-v1"
RISK_ADDON_MIN_HISTORY_DAYS = 150
RISK_ADDON_SCORE_WEIGHTS = {
    "history_coverage": 0.25,
    "cashflow_stability": 0.25,
    "repayment_performance": 0.35,
    "low_sales_resilience": 0.15,
}
RISK_ADDON_TIERS = (
    (80, "LOWER", 24.0),
    (65, "ELEVATED", 32.0),
)
RISK_ADDON_MAX_PAISE = 1500000
RISK_ADDON_CAP_RATIO = 0.90
