"""Merchant-selected business expenses share the existing lender and settlement ledger."""
from datetime import datetime, timedelta, timezone
from typing import Literal
import uuid
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from db.database import atomic_command, get_connection, lock_merchant
from .db_routes import expire_reservations
from .events import emit
from .services.cashflow import analyze_cashflow, compute_affordability
from .services.kfs import build_kfs_and_schedule, max_safe_loan_for_tenure
from .services.policy import TENURES, PRODUCT_MINIMUM

router=APIRouter()

class Need(BaseModel):
    merchant_id: str
    purpose: Literal["equipment","repair","working_capital","inventory"]
    requested_paise: int = Field(gt=0,le=10000000000)

class Expense(Need):
    tenure_days: Literal[30,45,60]
    evidence: str = Field(min_length=8,max_length=500)


@router.post("/db/product-options")
def options(need: Need):
    cf=analyze_cashflow(need.merchant_id)
    eligible=compute_affordability(need.merchant_id).eligibility_status=="ELIGIBLE_FOR_REVIEW"
    amount=need.requested_paise/100
    result=[]
    for tenure in TENURES:
        limit=max_safe_loan_for_tenure(cf.net_monthly_surplus,tenure) if eligible else 0
        terms,_=build_kfs_and_schedule(amount,cf.avg_daily_inflow,cf.net_monthly_surplus,tenure)
        result.append(dict(tenure_days=tenure,limit=limit,affordable=PRODUCT_MINIMUM<=amount<=limit,
            total_repayable=terms["total_repayable"],fee=terms["processing_fee"],interest=terms["total_interest"]))
    return result


@router.post("/db/business-applications")
@atomic_command
def submit(expense: Expense):
    conn=get_connection()
    lock_merchant(conn,expense.merchant_id)
    expire_reservations(conn,expense.merchant_id)
    if expense.purpose=="inventory":
        raise HTTPException(422,"Confirm the supplier order for inventory financing")
    if not any(o["affordable"] and o["tenure_days"]==expense.tenure_days for o in options(expense)):
        raise HTTPException(409,"Requested terms exceed current affordability")
    if conn.execute("""SELECT id FROM credit_applications WHERE merchant_id=? AND status NOT IN
        ('CLOSED','CANCELLED','REJECTED','EXPIRED')""",(expense.merchant_id,)).fetchone():
        raise HTTPException(409,"An active application already reserves capacity")
    now=datetime.now(timezone.utc)
    app_id="APP-"+uuid.uuid4().hex
    amount=expense.requested_paise/100
    conn.execute("""INSERT INTO credit_applications
        (id,merchant_id,invoice_number,original_total,own_funds,requested_loan,safe_loan_limit,
        optimised_total,optimised_loan,savings_amount,status,items_json,optimised_items_json,
        anomalies_json,explanation_json,created_at,updated_at,product_type,purpose)
        VALUES (?,?,'',?,0,?,?,?,?,0,'PENDING_LENDER_REVIEW','[]','[]','[]','[]',?,?,'business_expense',?)""",
        (app_id,expense.merchant_id,amount,amount,amount,amount,amount,now.isoformat(),now.isoformat(),expense.purpose))
    conn.execute("INSERT INTO business_requests VALUES (?,?,?,?)",(app_id,expense.requested_paise,expense.tenure_days,expense.evidence))
    conn.execute("INSERT INTO credit_reservations VALUES (?,?)",(app_id,(now+timedelta(minutes=30)).isoformat()))
    emit(conn,"credit","ApplicationSubmitted",expense.merchant_id,{"application_id":app_id})
    emit(conn,"credit","CapacityReserved",expense.merchant_id,{"application_id":app_id})
    return {"id":app_id,"status":"PENDING_LENDER_REVIEW"}

