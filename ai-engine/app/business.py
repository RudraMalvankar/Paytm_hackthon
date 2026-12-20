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
from .services.policy import (TENURES, PRODUCT_MINIMUM, RISK_ADDON_MIN_HISTORY_DAYS,
    RISK_ADDON_SCORE_WEIGHTS, RISK_ADDON_TIERS, RISK_ADDON_MAX_PAISE,
    RISK_ADDON_POLICY_VERSION, RISK_ADDON_CAP_RATIO)
from .services.consent import require_consent, require_risk_consent
from datetime import date
from statistics import mean, pstdev

router=APIRouter()

class Need(BaseModel):
    merchant_id: str
    purpose: Literal["equipment","repair","working_capital","inventory"]
    requested_paise: int = Field(gt=0,le=10000000000)

class Expense(Need):
    tenure_days: Literal[30,45,60]
    evidence: str = Field(min_length=8,max_length=500)


class OfferRequest(BaseModel):
    merchant_id: str
    total_need_paise: int = Field(gt=0, le=10000000000)
    own_funds_paise: int = Field(ge=0, le=10000000000)
    purpose: Literal["equipment","repair","working_capital","inventory"]
    tenure_days: Literal[30,45,60] = 60


def _risk_history(merchant_id):
    consent_id = require_risk_consent(merchant_id)
    conn = get_connection()
    rows = conn.execute("SELECT tx_date,inflow_amount FROM qr_transactions WHERE merchant_id=? AND tx_date>=? ORDER BY tx_date", (merchant_id,(date.today()-timedelta(days=180)).isoformat())).fetchall()
    paid = conn.execute("""SELECT COUNT(*) AS total,SUM(CASE WHEN status='PAID' THEN 1 ELSE 0 END) AS paid
        FROM repayments r JOIN credit_applications a ON a.id=r.application_id
        WHERE a.merchant_id=? AND a.status IN ('CLOSED','REPAYING')""", (merchant_id,)).fetchone()
    conn.close()
    observations = {r["tx_date"]: float(r["inflow_amount"]) for r in rows}
    values = list(observations.values())
    coverage = min(len(values) / RISK_ADDON_MIN_HISTORY_DAYS, 1.0)
    if len(values) < RISK_ADDON_MIN_HISTORY_DAYS:
        return consent_id, len(values), None
    avg = mean(values)
    cv = pstdev(values) / avg if avg else 1.0
    stability = max(0.0, min(100.0, 100.0 * (1.0 - min(cv, 1.0))))
    low_sales = sum(v < avg * 0.5 for v in values) / len(values)
    resilience = max(0.0, 100.0 * (1.0 - low_sales))
    repayment = 70.0
    if paid["total"]:
        repayment = 100.0 * (paid["paid"] or 0) / paid["total"]
    components = {
        "history_coverage": coverage * 100.0,
        "cashflow_stability": stability,
        "repayment_performance": repayment,
        "low_sales_resilience": resilience,
    }
    score = round(sum(components[k] * RISK_ADDON_SCORE_WEIGHTS[k] for k in components))
    tier = next(((name,rate) for cutoff,name,rate in RISK_ADDON_TIERS if score >= cutoff), None)
    return consent_id, len(values), {"score":score,"components":components,"tier":tier,"average_daily_inflow":avg}


@router.post("/db/risk-tiered-offer")
def risk_tiered_offer(request: OfferRequest):
    consent = require_consent(request.merchant_id)
    safe_aff = compute_affordability(request.merchant_id)
    safe_cf = analyze_cashflow(request.merchant_id)
    available_need = max(0, request.total_need_paise - request.own_funds_paise)
    safe_paise = min(available_need, int(safe_aff.recommended_safe_loan * 100))
    consent_id, observed_days, history = _risk_history(request.merchant_id)
    if history is None:
        return {"safe_amount_paise":safe_paise,"additional_amount_min_paise":0,"additional_amount_max_paise":0,
            "max_total_loan_paise":safe_paise,"risk_tier":"INSUFFICIENT_DATA","eligibility_status":"INSUFFICIENT_180D_HISTORY",
            "reason_codes":["NEED_150_OBSERVED_DAYS"],"observed_days":observed_days,"required_days":RISK_ADDON_MIN_HISTORY_DAYS,
            "policy_version":RISK_ADDON_POLICY_VERSION,"risk_consent_id":consent_id}
    tier, annual_rate = history["tier"] or ("NOT_ELIGIBLE",None)
    # The add-on uses a separate, stricter risk policy over the same verified
    # surplus. It may extend beyond the 80% safe ceiling, never beyond 90%.
    risk_cap = max_safe_loan_for_tenure(
        safe_cf.net_monthly_surplus,
        request.tenure_days,
        annual_rate_pct=annual_rate or 0.0,
        processing_fee_pct=1.0,
    ) * (RISK_ADDON_CAP_RATIO / 0.80)
    remaining_cap = max(0.0, risk_cap - safe_paise / 100)
    addon = min(max(0, available_need-safe_paise), RISK_ADDON_MAX_PAISE, int(remaining_cap*100)) if annual_rate else 0
    return {"safe_amount_paise":safe_paise,"additional_amount_min_paise":0,"additional_amount_max_paise":addon,
        "max_total_loan_paise":safe_paise+addon,"risk_tier":tier,"annual_rate_pct":annual_rate,
        "eligibility_status":"ELIGIBLE_FOR_LENDER_REVIEW" if addon else "NO_ADDON_CAPACITY",
        "reason_codes":["SIX_MONTH_HISTORY_ASSESSED","CAPACITY_CHECK_PASSED" if addon else "NO_EXTRA_REPAYMENT_CAPACITY"],
        "risk_score":history["score"],"score_components":history["components"],"observed_days":observed_days,
        "history_consent_id":consent_id,"safe_consent_id":consent,"profile_as_of":date.today().isoformat(),
        "policy_version":RISK_ADDON_POLICY_VERSION}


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

