import json
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timezone
from fastapi.testclient import TestClient
from app.main import app
from app.worker import project
from db import database
from db.seed import seed_database
import pytest

MID="M-RAMESH-001"
MERCHANT={"X-Internal-Token":"local-demo-internal-token","X-Actor-Role":"merchant","X-Actor-Id":MID}
LENDER={"X-Actor-Role":"lender","X-Actor-Id":"DEMO-LENDER"}

@pytest.fixture
def merchant(tmp_path,monkeypatch):
    monkeypatch.setattr(database,"DB_PATH",tmp_path/"workflow.db")
    pg = os.getenv("TEST_POSTGRES_URL")
    if pg:
        import psycopg
        schema = "test_" + uuid.uuid4().hex
        with psycopg.connect(pg,autocommit=True) as conn:
            conn.execute("CREATE SCHEMA " + schema)
        monkeypatch.setenv("DATABASE_URL", pg + ("&" if "?" in pg else "?") + "options=-csearch_path%3D" + schema)
        monkeypatch.setattr(database,"_PG_POOL",None)
    seed_database()
    database.init_db()
    client=TestClient(app,headers=MERCHANT)
    client.post("/db/consent",json={"merchant_id":MID}).raise_for_status()
    yield client
    if pg:
        database._PG_POOL.close()
        with psycopg.connect(pg,autocommit=True) as conn:
            conn.execute("DROP SCHEMA "+schema+" CASCADE")

def request_expense(client):
    return client.post("/db/business-applications",json=dict(merchant_id=MID,purpose="repair",
        requested_paise=500000,tenure_days=30,evidence="Refrigerator repair estimate"))

def test_shared_lifecycle(merchant):
    before=merchant.get("/ai/affordability/"+MID).json()
    with ThreadPoolExecutor(2) as pool:
        replies=list(pool.map(lambda _:request_expense(merchant),range(2)))
    assert sorted(r.status_code for r in replies)==[200,409]
    ident=next(r.json()["id"] for r in replies if r.is_success)
    path="/db/applications/"+ident
    decision=merchant.post(path+"/decide",headers=LENDER,json={"decision":"APPROVE"})
    decision.raise_for_status()
    terms=decision.json()["kfs"]
    assert merchant.post(path+"/accept",params={"terms_version":"old"}).status_code==409
    with ThreadPoolExecutor(2) as pool:
        replies=list(pool.map(lambda _:merchant.post(path+"/accept",params={"terms_version":terms["terms_version"]}),range(2)))
    assert all(r.is_success for r in replies)
    rows=merchant.get("/db/repayments",headers=LENDER,params={"application_id":ident}).json()
    for row in rows:
        merchant.post(f"/db/repayments/{row['id']}/simulate-pay",headers=LENDER).raise_for_status()
    merchant.post(f"/db/repayments/{rows[-1]['id']}/simulate-pay",headers=LENDER).raise_for_status()
    assert merchant.get(path).json()["status"]=="CLOSED"
    assert merchant.get("/ai/affordability/"+MID).json()==before
    conn=database.get_connection()
    assert conn.execute("SELECT COUNT(*) AS n FROM payouts WHERE application_id=?",(ident,)).fetchone()["n"]==1
    assert not conn.execute("SELECT * FROM credit_reservations WHERE application_id=?",(ident,)).fetchone()
    assert conn.execute("SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id=? AND action='LOAN_CLOSED'", (ident,)).fetchone()["n"] == 1
    conn.close()

def test_projection_consent_and_duplicate(merchant):
    conn=database.get_connection()
    e=json.loads(conn.execute("SELECT envelope FROM outbox_events WHERE merchant_id=?",(MID,)).fetchone()["envelope"])
    conn.close()
    from zoneinfo import ZoneInfo
    e.update(event_type="MerchantFinancialProfileUpdated",source_version=50,
        payload={"observed_days":60,"qr_trend_pct":25,"as_of":datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()})
    with database.transaction() as conn:
        project(conn,e)
        project(conn,e)
    result=merchant.get("/ai/triggers/"+MID).json()
    assert result["is_personalised"] and result["recommended_safe_loan"]>0
    merchant.post("/db/consent/withdraw",json={"merchant_id":MID}).raise_for_status()
    with database.transaction() as conn:
        project(conn,e)
    assert not merchant.get("/ai/triggers/"+MID).json()["is_personalised"]

def test_csv_stays_unverified(merchant):
    before=merchant.get("/ai/cashflow/"+MID).json()
    merchant.post("/db/merchants/"+MID+"/qr-upload",json={"csv_text":"2020-01-01,100\n2020-01-02,0\n2020-01-03,500"}).raise_for_status()
    assert merchant.get("/ai/cashflow/"+MID).json()==before



@pytest.mark.parametrize("policy", [True,False])
def test_auto_approval_authority_and_terms(merchant,monkeypatch,policy):
    monkeypatch.setenv("DEMO_POLICY_APPROVAL","true" if policy else "false")
    items=[dict(id="rice",name="Rice",qty=4,unit_price=1000,total=4000)]
    inputs=dict(merchant_id=MID,supplier_id="SUP-001",invoice_number="POLICY-001",own_funds=0,items=items)
    quote=merchant.post("/ai/optimize-order",json=inputs).json()
    application=merchant.post("/db/applications",json={**quote,**inputs,"anomalies":[],"auto_sanction":True})
    application.raise_for_status()
    result=application.json()
    if policy:
        assert result["status"]=="APPROVED_PENDING_ACCEPTANCE"
        assert result["kfs"]["assessment_context"]
        merchant.post("/db/applications/"+result["id"]+"/accept",params={"terms_version":result["kfs"]["terms_version"]}).raise_for_status()
    else:
        assert result["status"]=="PENDING_LENDER_REVIEW"


def test_reservation_expiry_and_reconsent(merchant):
    first=request_expense(merchant).json()["id"]
    with database.transaction() as conn:
        conn.execute("UPDATE credit_reservations SET expires_at='2000-01-01' WHERE application_id=?",(first,))
    assert merchant.get("/db/applications/"+first).json()["status"]=="EXPIRED"
    second=request_expense(merchant).json()["id"]
    version=merchant.post("/db/applications/"+second+"/decide",headers=LENDER,json={"decision":"APPROVE"}).json()["kfs"]["terms_version"]
    merchant.post("/db/consent/withdraw",json={"merchant_id":MID}).raise_for_status()
    merchant.post("/db/consent",json={"merchant_id":MID}).raise_for_status()
    assert merchant.post("/db/applications/"+second+"/accept",params={"terms_version":version}).status_code==409
    merchant.post("/db/applications/"+second+"/cancel").raise_for_status()
