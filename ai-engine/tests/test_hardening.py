import pytest
from fastapi.testclient import TestClient
from app.main import app
from db import database
from db.seed import seed_database

HEADERS = {"X-Internal-Token": "local-demo-internal-token", "X-Actor-Role": "merchant", "X-Actor-Id": "M-RAMESH-001"}

@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "hardening.db")
    seed_database()
    return TestClient(app, headers=HEADERS)


def consent(client):
    assert client.post("/db/consent", json={"merchant_id": "M-RAMESH-001", "granted": True}).status_code == 200


def test_internal_authentication():
    assert TestClient(app).get("/db/merchants").status_code == 401


def test_consent_and_ownership(client):
    assert client.get("/ai/affordability/M-RAMESH-001").status_code == 403
    assert client.get("/db/merchants/M-SUNITA-002").status_code == 403
    assert client.post("/db/consent", json={"merchant_id": "M-SUNITA-002"}).status_code == 403
    assert client.get("/db/merchants/M-RAMESH-001").json()["recent_qr_transactions"] == []
    assert len(client.get("/db/merchants").json()) == 1
    consent(client)
    assert client.get("/ai/affordability/M-RAMESH-001").status_code == 200
    client.post("/db/consent/withdraw", json={"merchant_id": "M-RAMESH-001"})
    assert client.get("/ai/cashflow/M-RAMESH-001").status_code == 403
    assert client.get("/ai/triggers/M-RAMESH-001").json()["recommended_safe_loan"] is None


@pytest.mark.parametrize("row", ["garbage,200", "2020-01-01,nan", "2020-01-01,-1", "2999-01-01,100", "2020-01-01,100,-2"])
def test_invalid_csv_preserves_history(client, row):
    consent(client)
    before = client.get("/ai/cashflow/M-RAMESH-001").json()
    result = client.post("/db/merchants/M-RAMESH-001/qr-upload", json={"csv_text": "date,amount\n2020-01-02,100\n2020-01-03,100\n" + row})
    assert result.status_code == 422
    assert client.get("/ai/cashflow/M-RAMESH-001").json() == before


def test_snapshot_staleness_and_canonical_lines(client):
    consent(client)
    item = {"id": "rice", "name": "Rice", "qty": 2, "unit_price": 1000, "total": 2000}
    payload = {"merchant_id": "M-RAMESH-001", "invoice_number": "TEST", "own_funds": 0, "items": [item]}
    result = client.post("/ai/optimize-order", json=payload)
    assert result.status_code == 200
    from app.services.snapshots import validate_snapshot
    validate_snapshot(result.json()["snapshot_id"], "M-RAMESH-001")
    consent(client)
    from fastapi import HTTPException
    with pytest.raises(HTTPException):
        validate_snapshot(result.json()["snapshot_id"], "M-RAMESH-001")
    payload["items"] = [item, item]
    assert client.post("/ai/optimize-order", json=payload).status_code == 422
    payload["items"] = [{**item, "total": 1}]
    assert client.post("/ai/optimize-order", json=payload).status_code == 422


def test_invalid_lender_decision(client):
    result = client.post("/db/applications/missing/decide", headers={"X-Actor-Role": "lender"}, json={"decision": "ANYTHING"})
    assert result.status_code == 422


def test_empty_extraction_does_not_invent_invoice(client):
    result = client.post("/ai/extract-invoice", json={"mode": "invoice", "raw_text": "unreadable text"})
    assert result.status_code == 422


def test_partial_payment_retries(client):
    conn = database.get_connection()
    row = conn.execute("SELECT * FROM repayments WHERE amount_due > amount_paid LIMIT 1").fetchone()
    conn.close()
    headers = {"X-Actor-Role": "lender"}
    url = f"/db/repayments/{row['id']}/simulate-pay"
    payload = {"event_id": "partial-1", "amount": 1}
    result = client.post(url, headers=headers, json=payload)
    assert result.status_code == 200, result.text
    assert result.json()["status"] == "SHORTFALL"
    retry = client.post(url, headers=headers, json=payload)
    assert retry.json()["amount_paid"] == result.json()["amount_paid"]
    assert client.post(url, headers=headers, json={**payload, "amount": 2}).status_code == 409
