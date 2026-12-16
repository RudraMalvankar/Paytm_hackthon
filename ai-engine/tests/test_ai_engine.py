import os
import tempfile
import pytest
from fastapi.testclient import TestClient

# Use isolated temp database for tests
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["STOCKBRIDGE_DB_PATH"] = _tmp_db.name

from app.main import app  # noqa: E402
from db.seed import seed_database  # noqa: E402

seed_database()
client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_extract_ramesh_preset():
    res = client.post("/ai/extract-invoice", json={"mode": "preset", "preset_id": "ramesh_festival", "supplier_id": "SUP-001"})
    assert res.status_code == 200
    data = res.json()
    assert data["total_amount"] == 35000.0
    assert len(data["items"]) == 4


def test_extract_regional_voice_hindi():
    res = client.post(
        "/ai/extract-invoice",
        json={
            "mode": "voice",
            "language": "hi",
            "raw_text": "10 bori chawal 1200 rupaye, 5 tin tel 2000 rupaye",
            "supplier_id": "SUP-001",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data["items"]) == 2
    assert data["total_amount"] == 22000.0


def test_affordability_and_safe_order_optimisation():
    aff_res = client.get("/ai/affordability/M-RAMESH-001")
    assert aff_res.status_code == 200
    aff = aff_res.json()
    assert aff["recommended_safe_loan"] >= 10000

    # Test exact Slide 6 math: Order 35,000 - Own 10,000 = 25,000 requested; Safe 18,000 -> Optimised 28,000, Saved 7,000 (28%)
    ext_res = client.post("/ai/extract-invoice", json={"mode": "preset", "preset_id": "ramesh_festival", "supplier_id": "SUP-001"})
    items = ext_res.json()["items"]

    opt_res = client.post(
        "/ai/optimize-order",
        json={
            "merchant_id": "M-RAMESH-001",
            "supplier_id": "SUP-001",
            "invoice_number": "INV-TEST-3501",
            "own_funds": 10000,
            "items": items,
            "safe_loan_limit": 18000,
        },
    )
    assert opt_res.status_code == 200
    opt = opt_res.json()
    assert opt["original_total"] == 35000.0
    assert opt["optimised_total"] == 28000.0
    assert opt["optimised_loan"] == 18000.0
    assert opt["savings_amount"] == 7000.0
    assert opt["borrowing_reduction_pct"] == 28.0
    assert opt["needs_optimisation"] is True


def test_end_to_end_application_and_lender_decision():
    ext = client.post("/ai/extract-invoice", json={"mode": "preset", "preset_id": "ramesh_festival", "supplier_id": "SUP-001"}).json()
    opt = client.post(
        "/ai/optimize-order",
        json={
            "merchant_id": "M-RAMESH-001",
            "supplier_id": "SUP-001",
            "invoice_number": ext["invoice_number"],
            "own_funds": 10000,
            "items": ext["items"],
            "safe_loan_limit": 18000,
        },
    ).json()

    create_res = client.post(
        "/db/applications",
        json={
            "merchant_id": "M-RAMESH-001",
            "supplier_id": "SUP-001",
            "invoice_number": ext["invoice_number"],
            "original_total": opt["original_total"],
            "own_funds": opt["own_funds"],
            "requested_loan": opt["requested_loan"],
            "safe_loan_limit": opt["safe_loan_limit"],
            "optimised_total": opt["optimised_total"],
            "optimised_loan": opt["optimised_loan"],
            "savings_amount": opt["savings_amount"],
            "items": ext["items"],
            "optimised_items": opt["optimised_items"],
            "anomalies": [],
            "explanations": opt["explanations"],
        },
    )
    assert create_res.status_code == 200
    app_id = create_res.json()["id"]

    dec_res = client.post(
        f"/db/applications/{app_id}/decide",
        json={"decision": "APPROVE", "lender_notes": "Approved in E2E test"},
    )
    assert dec_res.status_code == 200
    dec = dec_res.json()
    assert dec["status"] == "DISBURSED"
    assert dec["kfs"]["sanctioned_amount"] == 18000.0
    assert dec["utr"].startswith("UTR")
