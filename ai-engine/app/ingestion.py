import json
from .models import InvoiceItem
from datetime import date, datetime
from zoneinfo import ZoneInfo
from typing import Annotated, Literal
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from db.database import transaction, lock_merchant
from .events import emit
from .services.consent import SCOPE

router = APIRouter()
class Signal(BaseModel):
    model_config = ConfigDict(extra="forbid")
    merchant_id: str
    source_version: int = Field(gt=0,le=2**53)
    business_date: date
    amount_paise: int = Field(ge=0,le=10000000000)

class Daily(Signal):
    event_type: Literal["DailyQrAggregateUpserted"]
    tx_count: int = Field(ge=0,le=1000000)

class Order(Signal):
    event_type: Literal["PurchaseOrderConfirmed","PurchaseOrderCancelled","QuotationReceived","PurchaseIntentRecorded"]
    supplier_id: str | None = None
    lines: list[InvoiceItem] = Field(default_factory=list,max_length=60)
    order_id: str = Field(pattern=r"^ORD-[A-Za-z0-9-]{1,48}$")


@router.post("/db/signals")
def ingest(signal: Annotated[Daily | Order, Field(discriminator="event_type")], request: Request):
    if request.headers.get("x-actor-role") != "admin":
        raise HTTPException(403,"Demo publisher required")
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    if signal.business_date > today or isinstance(signal,Daily) and signal.business_date == today:
        raise HTTPException(422,"A complete business date is required")
    with transaction() as conn:
        if not lock_merchant(conn,signal.merchant_id):
            raise HTTPException(404,"Unknown merchant")
        consent = conn.execute("""SELECT id,granted FROM consent_records WHERE merchant_id=? AND scope=?
            ORDER BY granted_at DESC,id DESC LIMIT 1""",(signal.merchant_id,SCOPE)).fetchone()
        if not consent or not consent["granted"]:
            raise HTTPException(403,"Current consent required")
        if isinstance(signal,Daily):
            changed = conn.execute("""INSERT INTO qr_transactions(merchant_id,tx_date,inflow_amount,tx_count,provenance,source_version)
                VALUES (?,?,?,?,'synthetic_demo',?) ON CONFLICT(merchant_id,tx_date) DO UPDATE SET
                inflow_amount=excluded.inflow_amount,tx_count=excluded.tx_count,source_version=excluded.source_version,
                provenance=excluded.provenance WHERE qr_transactions.source_version<excluded.source_version""",
                (signal.merchant_id,signal.business_date.isoformat(),signal.amount_paise/100,signal.tx_count,signal.source_version))
            if not changed.rowcount:
                return {"status":"already_processed"}
        else:
            if signal.lines:
                supplier=conn.execute("SELECT verified FROM suppliers WHERE id=?",(signal.supplier_id,)).fetchone()
                if not supplier or not supplier["verified"]:
                    raise HTTPException(422,"Verified supplier required for reusable order lines")
                if any(round(i.qty*i.unit_price*100)!=round(i.total*100) for i in signal.lines) or sum(round(i.total*100) for i in signal.lines)!=signal.amount_paise:
                    raise HTTPException(422,"Order lines must match the confirmed total")
            changed=conn.execute("""INSERT INTO supplier_orders VALUES (?,?,?,?,?,?,?,?)
                ON CONFLICT(merchant_id,order_id) DO UPDATE SET consent_version=excluded.consent_version,
                source_version=excluded.source_version,business_date=excluded.business_date,status=excluded.status,
                supplier_id=excluded.supplier_id,lines_json=excluded.lines_json WHERE supplier_orders.source_version<excluded.source_version""",
                (signal.merchant_id,signal.order_id,consent["id"],signal.source_version,signal.business_date.isoformat(),signal.event_type,
                signal.supplier_id,json.dumps([i.model_dump() for i in signal.lines])))
            if not changed.rowcount:
                return {"status":"already_processed"}
        payload = signal.model_dump(mode="json",exclude={"merchant_id","event_type","supplier_id","lines"})
        event = emit(conn,"payment" if isinstance(signal,Daily) else "procurement",signal.event_type,
            signal.merchant_id,payload,consent["id"])
        return {"event_id":event["event_id"]}


@router.get("/db/merchants/{merchant_id}/recent-order")
def recent_order(merchant_id: str):
    from .services.consent import latest_consent
    from db.database import get_connection
    consent=latest_consent(merchant_id)
    if not consent or not consent["granted"]:
        return None
    conn=get_connection()
    try:
        row=conn.execute("""SELECT order_id,supplier_id,lines_json,business_date FROM supplier_orders
            WHERE merchant_id=? AND consent_version=? AND status IN ('QuotationReceived','PurchaseOrderConfirmed')
            AND lines_json!='[]' ORDER BY business_date DESC,source_version DESC LIMIT 1""",(merchant_id,consent["id"])).fetchone()
        return dict(order_id=row["order_id"],supplier_id=row["supplier_id"],items=json.loads(row["lines_json"])) if row else None
    finally:
        conn.close()
