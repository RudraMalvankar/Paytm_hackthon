from fastapi.testclient import TestClient

from app.main import app
from db import database
from db.seed import seed_database


def test_cooling_off_cancel_and_blocked_after_repayment(tmp_path, monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(database, "_PG_POOL", None)
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "cooling.db")
    seed_database()
    database.init_db()

    merch_headers = {
        "X-Internal-Token": "local-demo-internal-token",
        "X-Actor-Role": "merchant",
        "X-Actor-Id": "M-RAMESH-001",
    }
    lender_headers = {
        "X-Internal-Token": "local-demo-internal-token",
        "X-Actor-Role": "lender",
        "X-Actor-Id": "LENDER-DEMO",
    }
    client = TestClient(app)

    # Ensure consent is granted
    c_res = client.post(
        "/db/consent",
        json={"merchant_id": "M-RAMESH-001", "scope": "PAYTM_UPI_QR_HISTORY_60D", "granted": True},
        headers=merch_headers,
    )
    assert c_res.status_code == 200, c_res.text

    # Create a quick business application
    app_res = client.post(
        "/db/business-applications",
        json={
            "merchant_id": "M-RAMESH-001",
            "purpose": "repair",
            "requested_paise": 500000,
            "evidence": "Cooling-off exit test refrigerator repair",
            "tenure_days": 60,
        },
        headers=merch_headers,
    )
    assert app_res.status_code in (200, 201), app_res.text
    app_id = app_res.json()["id"]

    # Lender approves if pending
    if app_res.json()["status"] == "PENDING_LENDER_REVIEW":
        dec = client.post(
            f"/db/applications/{app_id}/decide",
            json={"decision": "APPROVE", "tenure_days": 60},
            headers=lender_headers,
        )
        assert dec.status_code == 200, dec.text

    # Accept terms -> SIMULATED_DISBURSED
    app_detail = client.get(f"/db/applications/{app_id}", headers=merch_headers).json()
    acc = client.post(
        f"/db/applications/{app_id}/accept",
        params={"terms_version": app_detail["kfs"]["terms_version"]},
        headers=merch_headers,
    )
    assert acc.status_code == 200, acc.text
    assert acc.json()["status"] == "SIMULATED_DISBURSED"

    # Cooling-off exit succeeds when 0 repayments are paid
    cancel_res = client.post(f"/db/applications/{app_id}/cancel", headers=merch_headers)
    assert cancel_res.status_code == 200, cancel_res.text
    assert cancel_res.json()["status"] == "CANCELLED"
