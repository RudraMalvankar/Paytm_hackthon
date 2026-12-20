import math
import pytest
from app.services.kfs import max_safe_loan_for_tenure, select_safe_tenure_and_limit


@pytest.mark.parametrize("surplus", [0, -100, 1, 100, 1000])
def test_no_forced_minimum(surplus):
    assert select_safe_tenure_and_limit(surplus)[1] == 0


@pytest.mark.parametrize("surplus", [2000, 5000, 15000, 16849.2, 50000])
def test_selected_limit_respects_repayment_capacity(surplus):
    tenure, principal = select_safe_tenure_and_limit(surplus)
    assert principal * (1.01 + .18 * tenure / 365) <= surplus * tenure / 30 * .8


@pytest.mark.parametrize("value", [math.nan, math.inf, -math.inf])
def test_nonfinite_surplus_rejected(value):
    with pytest.raises(ValueError):
        max_safe_loan_for_tenure(value, 30)


@pytest.mark.parametrize("tenure", [30, 45, 60])
def test_principal_ceiling_rounds_down(tenure):
    principal = max_safe_loan_for_tenure(12345.67, tenure)
    assert principal * (1.01 + .18 * tenure / 365) <= 12345.67 * tenure / 30 * .8


def test_caller_cannot_increase_backend_limit():
    from test_ai_engine import client
    response = client.post("/ai/optimize-order", json={
        "merchant_id": "M-RAMESH-001", "invoice_number": "LIMIT-TEST",
        "own_funds": 0, "safe_loan_limit": 999999, "items": []})
    assert response.status_code == 200
    ceiling = client.get("/ai/affordability/M-RAMESH-001").json()["recommended_safe_loan"]
    assert response.json()["safe_loan_limit"] == ceiling


@pytest.mark.parametrize("scenario,status", [
    ("empty", "INSUFFICIENT_DATA"),
    ("stale", "INSUFFICIENT_DATA"),
    ("kyc", "KYC_REVIEW_REQUIRED"),
    ("zero", "INSUFFICIENT_CASHFLOW"),
])
def test_blocked_assessments_have_zero_bounds(tmp_path, monkeypatch, scenario, status):
    from db import database
    from db.seed import seed_database
    from app.services.cashflow import compute_affordability
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "assessment.db")
    seed_database()
    from app.db_routes import record_consent, ConsentPayload
    record_consent(ConsentPayload(merchant_id="M-RAMESH-001", granted=True))
    conn = database.get_connection()
    if scenario == "empty":
        conn.execute("DELETE FROM qr_transactions WHERE merchant_id = ?", ("M-RAMESH-001",))
    elif scenario == "stale":
        conn.execute("UPDATE qr_transactions SET tx_date = '2000-' || substr(tx_date,6) WHERE merchant_id = ?", ("M-RAMESH-001",))
    elif scenario == "kyc":
        conn.execute("UPDATE merchants SET kyc_status = 'PENDING' WHERE id = ?", ("M-RAMESH-001",))
    else:
        conn.execute("UPDATE qr_transactions SET inflow_amount = 0 WHERE merchant_id = ?", ("M-RAMESH-001",))
    conn.commit()
    conn.close()
    result = compute_affordability("M-RAMESH-001")
    assert result.eligibility_status == status
    assert result.safe_loan_min == result.safe_loan_max == result.recommended_safe_loan == 0
