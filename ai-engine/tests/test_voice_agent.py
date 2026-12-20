import os
import tempfile
from fastapi.testclient import TestClient

_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["STOCKBRIDGE_DB_PATH"] = _tmp_db.name

from app.main import app  # noqa: E402
from db.seed import seed_database  # noqa: E402

seed_database()
client = TestClient(
    app,
    headers={
        "X-Internal-Token": "local-demo-internal-token",
        "X-Actor-Role": "admin",
        "X-Actor-Id": "TEST-ADMIN",
    },
)


def test_catalog_seeded():
    res = client.get("/db/catalog?festival_tag=sankranti")
    assert res.status_code == 200
    items = res.json()
    assert len(items) >= 5
    assert any("Til" in item["item_name"] for item in items)


def test_agent_consent_gate_then_voice_override_and_reminders():
    # Ensure Sunita starts without consent in this isolated DB
    start_res = client.post(
        "/ai/agent/turn",
        json={"merchant_id": "M-SUNITA-002", "action": "start", "text": "Namaste"},
    )
    assert start_res.status_code == 200
    start_data = start_res.json()
    assert start_data["consent_granted"] is False
    assert "cashflow" not in start_data["cards"]
    sid = start_data["session_id"]

    # Grant consent + voice qty & rate override
    turn2 = client.post(
        "/ai/agent/turn",
        json={
            "merchant_id": "M-SUNITA-002",
            "session_id": sid,
            "consent_granted": True,
            "text": "10 kilo til aur gud 60 rupaye",
        },
    )
    assert turn2.status_code == 200
    d2 = turn2.json()
    assert d2["consent_granted"] is True
    assert "affordability" in d2["cards"]
    assert "optimisation" in d2["cards"]
    til = next(i for i in d2["cards"]["stock_list"] if "til" in i["name"].lower())
    assert til["qty"] == 10
    gud = next(i for i in d2["cards"]["stock_list"] if "gud" in i["name"].lower())
    assert gud["unit_price"] == 60.0
    assert gud["price_source"] == "voice_override"

    # Confirm reminder ladder
    turn3 = client.post(
        "/ai/agent/turn",
        json={
            "merchant_id": "M-SUNITA-002",
            "session_id": sid,
            "action": "confirm_reminder",
            "text": "Haan reminder set karo",
        },
    )
    assert turn3.status_code == 200
    assert len(turn3.json()["cards"]["reminders"]) == 4

    rem_res = client.get("/db/reminders/M-SUNITA-002")
    assert rem_res.status_code == 200
    assert len(rem_res.json()) >= 4
