import csv
import io
from decimal import Decimal
import math
import os
import json
import uuid
from datetime import timedelta, date, datetime, timezone
from typing import Any, Dict, List, Optional, Literal
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field, ConfigDict
from db import get_connection, log_audit
from db.database import is_postgres, atomic_command, lock_merchant
from .events import emit
from .services.policy import POLICY_VERSION, PRODUCT_MINIMUM
from .services.anomaly import detect_anomalies
from .services.snapshots import context
from .services.snapshots import validate_snapshot
from .services.consent import require_consent, latest_consent
from .services.cashflow import analyze_cashflow, compute_affordability, inventory_ceiling
from .models import InvoiceItem
from .services.optimiser import optimize_order
from .services.kfs import max_safe_loan_for_tenure
from .services.kfs import build_kfs_and_schedule

router = APIRouter(prefix="/db", tags=["database"])


class ConsentPayload(BaseModel):
    merchant_id: str
    scope: str = "PAYTM_UPI_QR_HISTORY_60D"
    granted: bool = True


class QrCsvUploadPayload(BaseModel):
    csv_text: str = Field(min_length=10, max_length=100_000)


class ApplicationCreatePayload(BaseModel):
    snapshot_id: str
    model_config = ConfigDict(allow_inf_nan=False)
    merchant_id: str
    supplier_id: str
    invoice_number: str
    original_total: float
    own_funds: float
    requested_loan: float
    safe_loan_limit: float
    optimised_total: float
    optimised_loan: float
    savings_amount: float
    items: List[Dict[str, Any]]
    optimised_items: List[Dict[str, Any]]
    anomalies: List[Dict[str, Any]]
    explanations: List[str]
    auto_sanction: bool = False


class LenderDecisionPayload(BaseModel):
    decision: Literal["APPROVE", "ADJUST", "REJECT"]
    adjusted_loan: Optional[float] = Field(default=None, gt=0, le=100000000, allow_inf_nan=False)
    tenure_days: Optional[Literal[30, 45, 60]] = None
    lender_notes: str = ""
    actor_id: str = "LENDER-FINBRIDGE-01"


def lock_application(conn, app_id, repayment_id=None):
    if repayment_id is not None:
        row = conn.execute("SELECT application_id FROM repayments WHERE id=?", (repayment_id,)).fetchone()
        app_id = row["application_id"] if row else None
    app = conn.execute("SELECT merchant_id FROM credit_applications WHERE id=?", (app_id,)).fetchone()
    if app:
        lock_merchant(conn, app["merchant_id"])
        expire_reservations(conn, app["merchant_id"])


def expire_reservations(conn, merchant_id):
    now = datetime.now(timezone.utc).isoformat()
    conn.execute("""UPDATE credit_applications SET status='EXPIRED', updated_at=?
        WHERE merchant_id=? AND status IN ('PENDING_LENDER_REVIEW','APPROVED_PENDING_ACCEPTANCE')
        AND id IN (SELECT application_id FROM credit_reservations WHERE expires_at<=?)""", (now,merchant_id,now))


def approval_terms(conn, merchant_id, sanctioned, tenure_days, now):
    aff = compute_affordability(merchant_id)
    cf = analyze_cashflow(merchant_id)
    tenure = tenure_days or next((t for t in (30,45,60) if sanctioned <= max_safe_loan_for_tenure(cf.net_monthly_surplus, t)), 60)
    if aff.eligibility_status != "ELIGIBLE_FOR_REVIEW" or sanctioned < PRODUCT_MINIMUM or sanctioned > max_safe_loan_for_tenure(cf.net_monthly_surplus, tenure):
        raise HTTPException(409, "Current affordability does not support these terms")
    qr_rows = conn.execute(
        "SELECT inflow_amount FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date DESC LIMIT 30",
        (merchant_id,),
    ).fetchall()
    inflow_series = [float(r["inflow_amount"]) for r in reversed(qr_rows)] or [cf.avg_daily_inflow]

    kfs, schedule = build_kfs_and_schedule(
        sanctioned_amount=sanctioned,
        avg_daily_inflow=cf.avg_daily_inflow,
        net_monthly_surplus=cf.net_monthly_surplus,
        tenure_days=tenure,
        start_date=now,
        daily_inflow_series=inflow_series,
    )

    kfs["assessment_context"] = context(merchant_id)
    kfs.update(terms_version=uuid.uuid4().hex, consent_version=require_consent(merchant_id), policy_version=POLICY_VERSION)
    return kfs, schedule


@router.get("/merchants")
def list_merchants(request: Request) -> List[Dict[str, Any]]:
    conn = get_connection()
    rows = conn.execute("SELECT * FROM merchants ORDER BY id").fetchall()
    conn.close()
    return [dict(r) for r in rows if request.headers.get("x-actor-role") != "merchant" or r["id"] == request.headers.get("x-actor-id")]


@router.get("/merchants/{merchant_id}")
def get_merchant(merchant_id: str) -> Dict[str, Any]:
    conn = get_connection()
    row = conn.execute("SELECT * FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Merchant not found")
    consent = latest_consent(merchant_id)
    qr = conn.execute(
        "SELECT tx_date, inflow_amount, tx_count FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date DESC LIMIT 30",
        (merchant_id,),
    ).fetchall() if consent and consent["granted"] else []
    consents = conn.execute(
        "SELECT * FROM consent_records WHERE merchant_id = ? ORDER BY granted_at DESC",
        (merchant_id,),
    ).fetchall()
    conn.close()
    return {
        "merchant": dict(row),
        "recent_qr_transactions": [dict(r) for r in reversed(qr)] if consent and consent["granted"] else [],
        "consents": [dict(c) for c in consents],
    }


@router.post("/merchants/{merchant_id}/qr-upload")
@atomic_command
def upload_merchant_qr_csv(merchant_id: str, payload: QrCsvUploadPayload) -> Dict[str, Any]:
    require_consent(merchant_id)
    conn = get_connection()
    row = conn.execute("SELECT id FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Merchant not found")

    parsed = {}
    try:
        reader = csv.reader(io.StringIO(payload.csv_text.strip()))
        for index, raw in enumerate(reader):
            if not raw:
                continue
            if index == 0 and raw[0].strip().lower() in ("date", "tx_date"):
                continue
            if len(raw) not in (2, 3):
                raise ValueError("Each row needs date, amount and optional transaction count")
            day = date.fromisoformat(raw[0].strip())
            if day >= date.today():
                raise ValueError("Only complete historical days are accepted")
            amount = float(raw[1].strip().replace("₹", "").replace(",", ""))
            count = int(raw[2]) if len(raw) == 3 else 0
            if not math.isfinite(amount) or not 0 <= amount <= 1000000 or not 0 <= count <= 1000000:
                raise ValueError("Invalid daily amount or transaction count")
            value = (merchant_id, day.isoformat(), round(amount, 2), count)
            if day in parsed and parsed[day] != value:
                raise ValueError("Conflicting duplicate date")
            parsed[day] = value
        if not 3 <= len(parsed) <= 365:
            raise ValueError("CSV requires 3 to 365 distinct historical days")
    except (ValueError, csv.Error) as exc:
        conn.close()
        raise HTTPException(status_code=422, detail=str(exc))
    parsed_rows = list(parsed.values())

    conn.execute("DELETE FROM uploaded_qr_days WHERE merchant_id = ?", (merchant_id,))
    conn.executemany(
        "INSERT INTO uploaded_qr_days VALUES (?, ?, ?, ?)",
        [(mid, day, round(amount * 100), count) for mid, day, amount, count in parsed_rows],
    )
    conn.commit()
    conn.close()

    avg_inflow = round(sum(r[2] for r in parsed_rows) / len(parsed_rows), 2)
    log_audit("merchant", merchant_id, "QR_CSV_UPLOADED", "qr_transactions", merchant_id, {"days": len(parsed_rows), "avg_daily_inflow": avg_inflow})
    return {"merchant_id": merchant_id, "days_imported": len(parsed_rows), "avg_daily_inflow": avg_inflow}


@router.get("/suppliers")
def list_suppliers() -> List[Dict[str, Any]]:
    conn = get_connection()
    rows = conn.execute("SELECT * FROM suppliers ORDER BY id").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def consent_changed(conn,payload,cid,granted):
    from .services.consent import SCOPE
    if payload.scope != SCOPE:
        return
    invalidated=conn.execute("""UPDATE credit_opportunities SET status='EXPIRED'
        WHERE merchant_id=? AND status IN ('READY','SNOOZED') RETURNING id""",(payload.merchant_id,)).fetchall()
    for row in invalidated:
        emit(conn,"opportunity","OpportunityExpired",payload.merchant_id,{"opportunity_id":row["id"]},cid)
        emit(conn,"notifications","OpportunityWithdrawn",payload.merchant_id,{"opportunity_id":row["id"]},cid)
    for table in ("merchant_financial_profiles","merchant_procurement_profiles","notification_inbox","supplier_orders"):
        conn.execute(f"DELETE FROM {table} WHERE merchant_id=?", (payload.merchant_id,))
    conn.execute("DELETE FROM scheduled_signals WHERE merchant_id=?", (payload.merchant_id,))
    if granted:
        from .services.triggers import FESTIVAL_CALENDAR
        merchant = conn.execute("SELECT city,category FROM merchants WHERE id=?", (payload.merchant_id,)).fetchone()
        for event in FESTIVAL_CALENDAR:
            if event["date"] >= date.today() and "Maharashtra" in merchant["city"] and any(
                category in merchant["category"] for category in ("Kirana","Grocery")):
                due = event["date"] - timedelta(days=int(os.getenv("FESTIVAL_LEAD_DAYS","14")))
                conn.execute("INSERT INTO scheduled_signals VALUES (?,?,?,?,?)",
                    (payload.merchant_id,cid,event["festival_name"],due.isoformat(),event["date"].isoformat()))
    emit(conn,"consent","ConsentGranted" if granted else "ConsentWithdrawn",payload.merchant_id,{},cid)


@router.post("/consent")
@atomic_command
def record_consent(payload: ConsentPayload) -> Dict[str, Any]:
    conn = get_connection()
    lock_merchant(conn, payload.merchant_id)
    cid = f"CON-{uuid.uuid4().hex[:8].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO consent_records (id, merchant_id, scope, granted, granted_at) VALUES (?, ?, ?, ?, ?)",
        (cid, payload.merchant_id, payload.scope, 1 if payload.granted else 0, now_iso),
    )
    consent_changed(conn, payload, cid, payload.granted)
    conn.commit()
    conn.close()
    log_audit("merchant", payload.merchant_id, "CONSENT_UPDATED", "consent", cid, payload.model_dump())
    return {"id": cid, "merchant_id": payload.merchant_id, "scope": payload.scope, "granted": payload.granted, "granted_at": now_iso}


@router.post("/consent/withdraw")
@atomic_command
def withdraw_consent(payload: ConsentPayload) -> Dict[str, Any]:
    conn = get_connection()
    lock_merchant(conn, payload.merchant_id)
    cid = f"CON-{uuid.uuid4().hex[:8].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO consent_records (id, merchant_id, scope, granted, granted_at) VALUES (?, ?, ?, ?, ?)",
        (cid, payload.merchant_id, payload.scope, 0, now_iso),
    )
    consent_changed(conn, payload, cid, False)
    conn.commit()
    conn.close()
    log_audit("merchant", payload.merchant_id, "CONSENT_WITHDRAWN", "consent", cid, {"scope": payload.scope, "granted": False})
    return {"id": cid, "merchant_id": payload.merchant_id, "scope": payload.scope, "granted": False, "withdrawn_at": now_iso}


@router.post("/applications")
@atomic_command
def create_application(payload: ApplicationCreatePayload) -> Dict[str, Any]:
    require_consent(payload.merchant_id)
    source, saved = validate_snapshot(payload.snapshot_id, payload.merchant_id)
    if any(source[field] != getattr(payload, field) for field in ("supplier_id", "invoice_number", "own_funds", "items")):
        raise HTTPException(409, "Confirmed order differs from assessed order")
    if saved["safe_loan_limit"] != payload.safe_loan_limit:
        raise HTTPException(409, "Borrowing ceiling differs from confirmed assessment")
    requested_tenure = source.get("tenure_days")
    if payload.own_funds < 0 or payload.safe_loan_limit < 0:
        raise HTTPException(422, "Amounts must be non-negative")
    try:
        items = [InvoiceItem(**item) for item in payload.items]
        canonical = optimize_order(items, payload.own_funds, min(payload.safe_loan_limit, inventory_ceiling(payload.merchant_id, requested_tenure)))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    for field in ("original_total", "requested_loan", "optimised_total", "optimised_loan", "savings_amount", "safe_loan_limit"):
        if abs(getattr(payload, field) - getattr(canonical, field)) > 0.001:
            raise HTTPException(409, "Order changed or totals were altered. Recalculate and confirm again.")
    payload.optimised_items = [item.model_dump() for item in canonical.optimised_items]
    payload.explanations = canonical.explanations
    conn = get_connection()
    lock_merchant(conn, payload.merchant_id)
    validate_snapshot(payload.snapshot_id, payload.merchant_id)
    expire_reservations(conn, payload.merchant_id)
    active = conn.execute("SELECT id FROM credit_applications WHERE merchant_id = ? AND status NOT IN ('REJECTED', 'CLOSED', 'CANCELLED', 'EXPIRED')", (payload.merchant_id,)).fetchone()
    if active:
        conn.close()
        raise HTTPException(409, "An active application already reserves this merchant's capacity")
    supplier = conn.execute("SELECT verified FROM suppliers WHERE id = ?", (payload.supplier_id,)).fetchone()
    duplicate = conn.execute("SELECT id FROM credit_applications WHERE merchant_id = ? AND supplier_id = ? AND invoice_number = ?", (payload.merchant_id, payload.supplier_id, payload.invoice_number)).fetchone()
    if not supplier or not supplier["verified"]:
        conn.close()
        raise HTTPException(409, "Verified supplier required")
    if duplicate:
        conn.close()
        raise HTTPException(409, "Invoice already submitted")
    payload.anomalies = [flag.model_dump() for flag in detect_anomalies(payload.merchant_id, payload.invoice_number, payload.supplier_id, items, payload.original_total)]
    if any(flag["severity"] == "high" for flag in payload.anomalies):
        conn.close()
        raise HTTPException(409, "High severity invoice findings require review")
    app_id = f"APP-{datetime.now(timezone.utc).year}-{uuid.uuid4().hex}"
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    initial_status = "PENDING_LENDER_REVIEW"
    kfs_obj = None

    if os.getenv("DEMO_POLICY_APPROVAL") == "true" and canonical.optimised_loan > 0:
        kfs_obj, schedule = approval_terms(conn, payload.merchant_id, canonical.optimised_loan, requested_tenure, now)
        initial_status = "APPROVED_PENDING_ACCEPTANCE"

    conn.execute(
        """
        INSERT INTO credit_applications (
            id, merchant_id, supplier_id, invoice_number, original_total, own_funds,
            requested_loan, safe_loan_limit, optimised_total, optimised_loan, savings_amount,
            status, items_json, optimised_items_json, anomalies_json, explanation_json, kfs_json,
            lender_notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            app_id,
            payload.merchant_id,
            payload.supplier_id,
            payload.invoice_number,
            payload.original_total,
            payload.own_funds,
            payload.requested_loan,
            payload.safe_loan_limit,
            payload.optimised_total,
            payload.optimised_loan,
            payload.savings_amount,
            initial_status,
            json.dumps(payload.items),
            json.dumps(payload.optimised_items),
            json.dumps(payload.anomalies),
            json.dumps(payload.explanations),
            json.dumps(kfs_obj) if kfs_obj else None,
            "Instant pre-qualified policy approval (within 80% surplus cap & verified supplier)." if kfs_obj else None,
            now_iso,
            now_iso,
        ),
    )
    conn.execute("UPDATE credit_applications SET requested_tenure_days=? WHERE id=?", (requested_tenure,app_id))
    conn.execute("INSERT INTO credit_reservations VALUES (?,?)", (app_id,(now + timedelta(minutes=30)).isoformat()))
    emit(conn,"credit","ApplicationSubmitted",payload.merchant_id,{"application_id":app_id})
    emit(conn,"credit","CapacityReserved",payload.merchant_id,{"application_id":app_id})
    if kfs_obj:
        emit(conn,"credit","TermsApproved",payload.merchant_id,{"application_id":app_id})
        repay_rows = [
            (app_id, row["due_date"], row["amount_due"], 0.0, row["channel"], row["status"])
            for row in schedule
        ]
        conn.executemany(
            "INSERT INTO repayments (application_id, due_date, amount_due, amount_paid, channel, status) VALUES (?, ?, ?, ?, ?, ?)",
            repay_rows,
        )
    conn.commit()
    conn.close()
    log_audit("merchant", payload.merchant_id, "APPLICATION_CONFIRMED", "credit_application", app_id, {
        "original_total": payload.original_total,
        "optimised_loan": payload.optimised_loan,
        "savings_amount": payload.savings_amount,
        "auto_sanctioned": bool(kfs_obj),
    })
    return {"id": app_id, "status": initial_status, "kfs": kfs_obj, "created_at": now_iso}


@router.get("/pilot-summary")
def pilot_summary() -> Dict[str, Any]:
    conn = get_connection()
    row = conn.execute(
        "SELECT COUNT(*) AS count, COALESCE(SUM(requested_loan), 0) AS total_requested, COALESCE(SUM(savings_amount), 0) AS total_saved FROM credit_applications"
    ).fetchone()
    conn.close()
    return {
        "count": int(row["count"]),
        "total_requested": float(row["total_requested"]),
        "total_saved": float(row["total_saved"]),
    }


@router.get("/applications")
@atomic_command
def list_applications() -> List[Dict[str, Any]]:
    conn = get_connection()
    rows = conn.execute(
        """
        SELECT a.*, m.name as merchant_name, m.business_name, m.kyc_status, m.credit_score,
               s.name as supplier_name, s.upi_vpa as supplier_upi, b.evidence, b.requested_tenure
        FROM credit_applications a
        LEFT JOIN business_requests b ON b.application_id=a.id
        LEFT JOIN merchants m ON a.merchant_id = m.id
        LEFT JOIN suppliers s ON a.supplier_id = s.id
        ORDER BY a.created_at DESC
        """
    ).fetchall()
    conn.close()
    result = []
    consent_cache: Dict[str, Any] = {}
    cf_cache: Dict[str, Any] = {}
    for r in rows:
        mid = r["merchant_id"]
        if mid not in consent_cache:
            consent_cache[mid] = latest_consent(mid)
        consent = consent_cache[mid]
        if not consent or not consent["granted"]:
            continue
        if mid not in cf_cache:
            cf_cache[mid] = analyze_cashflow(mid)
        cf = cf_cache[mid]
        d = dict(r)
        d["avg_daily_inflow"] = cf.avg_daily_inflow
        d["net_surplus"] = cf.net_monthly_surplus
        d["items"] = json.loads(d.pop("items_json"))
        d["optimised_items"] = json.loads(d.pop("optimised_items_json"))
        d["anomalies"] = json.loads(d.pop("anomalies_json"))
        d["explanations"] = json.loads(d.pop("explanation_json"))
        d["kfs"] = json.loads(d["kfs_json"]) if d.get("kfs_json") else None
        d.pop("kfs_json", None)
        result.append(d)
    return result


@router.post("/applications/{app_id}/decide")
@atomic_command
def decide_application(
    app_id: str,
    payload: LenderDecisionPayload,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
) -> Dict[str, Any]:
    conn = get_connection()
    lock_application(conn, app_id)
    if idempotency_key:
        idempotency_key = app_id + "/" + idempotency_key
        existing_idem = conn.execute(
            "SELECT response_json FROM idempotency_keys WHERE key = ? AND endpoint = ?",
            (idempotency_key, f"/db/applications/{app_id}/decide"),
        ).fetchone()
        if existing_idem:
            conn.close()
            saved = json.loads(existing_idem["response_json"])
            if saved.get("request") != payload.model_dump():
                raise HTTPException(409, "Idempotency key was used with different terms")
            return saved["response"]

    app_row = conn.execute("SELECT * FROM credit_applications WHERE id = ?", (app_id,)).fetchone()
    if not app_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Application not found")

    if app_row["status"] != "PENDING_LENDER_REVIEW":
        conn.close()
        raise HTTPException(status_code=409, detail=f"Application {app_id} already finalized as {app_row['status']}.")

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    decision = payload.decision.upper()

    if decision == "REJECT":
        conn.execute(
            "UPDATE credit_applications SET status = ?, lender_notes = ?, updated_at = ? WHERE id = ?",
            ("REJECTED", payload.lender_notes or "Rejected by lender credit policy.", now_iso, app_id),
        )
        res = {"id": app_id, "status": "REJECTED"}
        if idempotency_key:
            conn.execute(
                "INSERT OR IGNORE INTO idempotency_keys (key, endpoint, response_json, created_at) VALUES (?, ?, ?, ?)",
                (idempotency_key, f"/db/applications/{app_id}/decide", json.dumps({"request": payload.model_dump(), "response": res}), now_iso),
            )
        conn.execute("DELETE FROM credit_reservations WHERE application_id=?",(app_id,))
        emit(conn,"credit","ApplicationRejected",app_row["merchant_id"],{"application_id":app_id})
        conn.commit()
        conn.close()
        log_audit("lender", payload.actor_id, "LENDER_REJECTED", "credit_application", app_id, {"notes": payload.lender_notes})
        return res

    sanctioned = float(payload.adjusted_loan) if (decision == "ADJUST" and payload.adjusted_loan is not None) else float(app_row["optimised_loan"])

    if decision == "ADJUST" and payload.adjusted_loan is None:
        conn.close()
        raise HTTPException(422, "Adjusted amount required")
    if sanctioned <= 0 or Decimal(str(sanctioned)) > Decimal(str(app_row["optimised_loan"])):
        conn.close()
        raise HTTPException(409, "Amount exceeds confirmed financing need")
    if Decimal(str(sanctioned)) != Decimal(str(app_row["optimised_loan"])):
        conn.close()
        raise HTTPException(409, "Changed financing requires a revised merchant order")
    business = conn.execute("SELECT requested_tenure FROM business_requests WHERE application_id=?", (app_id,)).fetchone()
    selected_tenure = business["requested_tenure"] if business else app_row["requested_tenure_days"]
    if selected_tenure and payload.tenure_days and payload.tenure_days != selected_tenure:
        raise HTTPException(409, "Merchant must confirm a revised tenure")
    tenure = selected_tenure or payload.tenure_days
    kfs, schedule = approval_terms(conn, app_row["merchant_id"], sanctioned, tenure, now)
    updated = conn.execute(
        "UPDATE credit_applications SET status = ?, optimised_loan = ?, kfs_json = ?, lender_notes = ?, updated_at = ? WHERE id = ? AND status = 'PENDING_LENDER_REVIEW'",
        ("APPROVED_PENDING_ACCEPTANCE", sanctioned, json.dumps(kfs), payload.lender_notes or "Approved & KFS issued.", now_iso, app_id),
    )

    if updated.rowcount != 1:
        conn.close()
        raise HTTPException(409, "Application state changed")

    repay_rows = [
        (app_id, row["due_date"], row["amount_due"], 0.0, row["channel"], row["status"])
        for row in schedule
    ]
    conn.executemany(
        "INSERT INTO repayments (application_id, due_date, amount_due, amount_paid, channel, status) VALUES (?, ?, ?, ?, ?, ?)",
        repay_rows,
    )

    emit(conn,"credit","TermsApproved",app_row["merchant_id"],{"application_id":app_id})
    res = {"id": app_id, "status": "APPROVED_PENDING_ACCEPTANCE", "kfs": kfs}
    if idempotency_key:
        conn.execute(
            "INSERT OR IGNORE INTO idempotency_keys (key, endpoint, response_json, created_at) VALUES (?, ?, ?, ?)",
            (idempotency_key, f"/db/applications/{app_id}/decide", json.dumps({"request": payload.model_dump(), "response": res}), now_iso),
        )
    conn.commit()
    conn.close()
    log_audit("lender", payload.actor_id, f"LENDER_{decision}", "credit_application", app_id, {"sanctioned": sanctioned, "status": "APPROVED_PENDING_ACCEPTANCE"})
    return res


@router.get("/payouts")
def list_payouts() -> List[Dict[str, Any]]:
    conn = get_connection()
    rows = conn.execute(
        """
        SELECT p.*, s.name as supplier_name, s.upi_vpa
        FROM payouts p
        LEFT JOIN suppliers s ON p.supplier_id = s.id
        ORDER BY p.disbursed_at DESC
        """
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@router.get("/repayments")
def list_repayments(application_id: Optional[str] = None) -> List[Dict[str, Any]]:
    conn = get_connection()
    if application_id:
        rows = conn.execute("SELECT * FROM repayments WHERE application_id = ? ORDER BY due_date ASC", (application_id,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM repayments ORDER BY id DESC LIMIT 50").fetchall()
    conn.close()
    return [dict(r) for r in rows]


class RepaymentEvent(BaseModel):
    event_id: str = Field(min_length=1, max_length=100)
    amount: float = Field(ge=0, le=100000000, allow_inf_nan=False)


@router.post("/repayments/{repay_id}/simulate-pay")
@atomic_command
def simulate_repayment(repay_id: int, payload: Optional[RepaymentEvent] = None):
    conn = get_connection()
    lock_application(conn, app_id=None, repayment_id=repay_id)
    row = conn.execute("SELECT * FROM repayments WHERE id = ?" + (" FOR UPDATE" if is_postgres() else ""), (repay_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Repayment record not found")
    app = conn.execute("SELECT status,merchant_id,kfs_json FROM credit_applications WHERE id = ?", (row["application_id"],)).fetchone()
    if app["status"] not in ("DISBURSED", "SIMULATED_DISBURSED", "REPAYING", "CLOSED"):
        conn.close()
        raise HTTPException(409, "Payout has not been released")
    due = Decimal(str(row["amount_due"]))
    previous = Decimal(str(row["amount_paid"]))
    balance = due - previous
    requested = Decimal(str(payload.amount)) if payload else balance
    event_id = payload.event_id if payload else f"full-payment-{repay_id}"
    prior = conn.execute("SELECT * FROM repayment_events WHERE event_id = ?", (event_id,)).fetchone()
    if prior:
        if prior["repayment_id"] != repay_id or payload and Decimal(str(prior["amount"])) != requested:
            raise HTTPException(409, "Payment event reused with different values")
        if prior["response_json"]:
            return json.loads(prior["response_json"])
        return {"id": repay_id, "status": row["status"], "amount_paid": float(previous)}
    if requested.quantize(Decimal("0.01")) != requested or requested > balance:
        raise HTTPException(422, "Payment exceeds balance or paise precision")
    amount = float(requested)
    paid = float(previous + requested)
    status = "PAID" if previous + requested == due else "SHORTFALL"
    response = {"id":repay_id,"status":status,"amount_paid":paid,"balance":float(balance-requested)}
    inserted=conn.execute("INSERT OR IGNORE INTO repayment_events(event_id,repayment_id,amount,created_at,response_json) VALUES (?,?,?,?,?)",
        (event_id,repay_id,amount,datetime.now(timezone.utc).isoformat(),json.dumps(response)))
    if not inserted.rowcount:
        raise HTTPException(409,"Payment event already used")

    conn.execute("UPDATE repayments SET amount_paid = ?, status = ? WHERE id = ?", (paid, status, repay_id))
    app_id = row["application_id"]
    remaining = conn.execute("SELECT id FROM repayments WHERE application_id=? AND amount_paid < amount_due LIMIT 1",(app_id,)).fetchone()
    emit(conn,"credit","RepaymentRecorded",app["merchant_id"],{"application_id":app_id,"amount_paise":round(amount*100)})
    if not remaining and app["status"] != "CLOSED":
        settled = conn.execute("SELECT SUM(amount_paid) AS total FROM repayments WHERE application_id=?",(app_id,)).fetchone()["total"]
        agreed = json.loads(app["kfs_json"] or "{}").get("total_repayable")
        if agreed is None or round(Decimal(str(settled)),2) != Decimal(str(agreed)):
            raise HTTPException(409,"Repayment schedule requires reconciliation with accepted terms")
        conn.execute("UPDATE repayments SET status='PAID' WHERE application_id=?", (app_id,))
        conn.execute("UPDATE credit_applications SET status='CLOSED',updated_at=? WHERE id=?", (datetime.now(timezone.utc).isoformat(),app_id))
        conn.execute("DELETE FROM credit_reservations WHERE application_id=?", (app_id,))
        emit(conn,"credit","LoanClosed",app["merchant_id"],{"application_id":app_id})
        log_audit("system", "SIMULATED_SETTLEMENT", "LOAN_CLOSED", "credit_application", app_id, {})
    elif remaining:
        conn.execute("UPDATE credit_applications SET status='REPAYING',updated_at=? WHERE id=?", (datetime.now(timezone.utc).isoformat(), app_id))
    conn.commit()
    conn.close()
    log_audit("system", "SIMULATED_SETTLEMENT", "REPAYMENT_CAPTURED", "repayment", str(repay_id), {"amount": amount, "event_id": event_id})
    return response


@router.get("/audit-logs")
def list_audit_logs() -> List[Dict[str, Any]]:
    conn = get_connection()
    rows = conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 50").fetchall()
    conn.close()
    result = []
    for r in rows:
        d = dict(r)
        d["details"] = json.loads(d.pop("details_json"))
        result.append(d)
    return result


@router.get("/applications/{app_id}")
@atomic_command
def application_detail(app_id: str, request: Request):
    conn = get_connection()
    lock_application(conn, app_id)
    row = conn.execute("SELECT * FROM credit_applications WHERE id = ?", (app_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(404, "Application not found")
    if request.headers.get("x-actor-role") == "merchant" and request.headers.get("x-actor-id") != row["merchant_id"]:
        raise HTTPException(403, "Merchant ownership mismatch")
    return {"id": app_id, "status": row["status"], "kfs": json.loads(row["kfs_json"]) if row["kfs_json"] else None}


@router.post("/applications/{app_id}/accept")
@atomic_command
def accept_terms(app_id: str, request: Request, terms_version: str):
    if request.headers.get("x-actor-role") != "merchant":
        raise HTTPException(403, "Merchant acceptance required")
    conn = get_connection()
    lock_application(conn, app_id)
    row = conn.execute("SELECT * FROM credit_applications WHERE id = ?", (app_id,)).fetchone()
    if not row or row["merchant_id"] != request.headers.get("x-actor-id"):
        conn.close()
        raise HTTPException(403, "Merchant ownership mismatch")
    terms = json.loads(row["kfs_json"] or "{}")
    if terms.get("terms_version") != terms_version:
        raise HTTPException(409, "Terms version changed")
    if row["status"] == "SIMULATED_DISBURSED":
        conn.close()
        return {"id": app_id, "status": "SIMULATED_DISBURSED"}
    require_consent(row["merchant_id"])
    terms = json.loads(row["kfs_json"] or "{}")
    supplier = conn.execute("SELECT verified FROM suppliers WHERE id = ?", (row["supplier_id"],)).fetchone()
    if terms.get("policy_version") != POLICY_VERSION or terms.get("consent_version") != require_consent(row["merchant_id"]):
        raise HTTPException(409, "Consent or policy changed")
    approval_terms(conn, row["merchant_id"], terms["sanctioned_amount"], terms["tenure_days"], datetime.now(timezone.utc))
    if terms.get("assessment_context") != context(row["merchant_id"]) or (row["product_type"] == "inventory" and (not supplier or not supplier["verified"])):
        conn.close()
        raise HTTPException(409, "Financial data or supplier changed. New review required")
    now = datetime.now(timezone.utc).isoformat()
    updated = conn.execute("UPDATE credit_applications SET status = 'SIMULATED_DISBURSED', updated_at = ? WHERE id = ? AND status = 'APPROVED_PENDING_ACCEPTANCE'", (now, app_id))
    if updated.rowcount != 1:
        conn.close()
        raise HTTPException(409, "No final terms awaiting acceptance")
    conn.execute("INSERT INTO payouts (id, application_id, supplier_id, amount, utr_reference, status, disbursed_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("PAY-" + uuid.uuid4().hex, app_id, row["supplier_id"] or "", row["optimised_loan"], "SIM-" + uuid.uuid4().hex, "SIMULATED_DISBURSED", now))
    if row["product_type"] == "business_expense":
        conn.execute("UPDATE payouts SET beneficiary_type='merchant' WHERE application_id=?", (app_id,))
    emit(conn,"credit","TermsAccepted",row["merchant_id"],{"application_id":app_id})
    emit(conn,"credit","PayoutSimulated",row["merchant_id"],{"application_id":app_id})
    conn.commit()
    conn.close()
    return {"id": app_id, "status": "SIMULATED_DISBURSED"}


@router.get("/catalog")
def list_catalog(festival_tag: Optional[str] = None, supplier_id: Optional[str] = None) -> List[Dict[str, Any]]:
    conn = get_connection()
    query = """
        SELECT c.*, s.name AS supplier_name, s.upi_vpa AS supplier_upi
        FROM supplier_catalog c
        JOIN suppliers s ON c.supplier_id = s.id
        WHERE 1=1
    """
    params: List[Any] = []
    if festival_tag:
        query += " AND (c.festival_tag = ? OR c.festival_tag IS NULL)"
        params.append(festival_tag)
    if supplier_id:
        query += " AND c.supplier_id = ?"
        params.append(supplier_id)
    query += " ORDER BY c.id"
    rows = conn.execute(query, params).fetchall()
    conn.close()
    return [dict(r) for r in rows]


class ReminderCreatePayload(BaseModel):
    merchant_id: str
    festival: str
    stage: str = "T-7d"
    due_date: str
    message: str


@router.get("/reminders/{merchant_id}")
def list_reminders(merchant_id: str, request: Request) -> List[Dict[str, Any]]:
    if request.headers.get("x-actor-role") == "merchant" and request.headers.get("x-actor-id") != merchant_id:
        raise HTTPException(403, "Merchant ownership mismatch")
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM reminders WHERE merchant_id = ? ORDER BY due_date ASC",
        (merchant_id,),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@router.post("/reminders")
def create_reminder(payload: ReminderCreatePayload, request: Request) -> Dict[str, Any]:
    if request.headers.get("x-actor-role") == "merchant" and request.headers.get("x-actor-id") != payload.merchant_id:
        raise HTTPException(403, "Merchant ownership mismatch")
    rem_id = f"REM-{uuid.uuid4().hex[:8].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    conn.execute(
        """
        INSERT INTO reminders (id, merchant_id, festival, stage, due_date, message, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)
        """,
        (rem_id, payload.merchant_id, payload.festival, payload.stage, payload.due_date, payload.message, now_iso),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM reminders WHERE id = ?", (rem_id,)).fetchone()
    conn.close()
    return dict(row)


@router.get("/merchants/{merchant_id}/repayment-summary")
def merchant_repayment_summary(merchant_id: str, request: Request) -> Dict[str, Any]:
    if request.headers.get("x-actor-role") == "merchant" and request.headers.get("x-actor-id") != merchant_id:
        raise HTTPException(403, "Merchant ownership mismatch")
    conn = get_connection()
    app_row = conn.execute(
        """
        SELECT id, status, optimised_loan, kfs_json
        FROM credit_applications
        WHERE merchant_id = ?
          AND status IN ('DISBURSED', 'SIMULATED_DISBURSED', 'REPAYING', 'CLOSED')
        ORDER BY updated_at DESC
        LIMIT 1
        """,
        (merchant_id,),
    ).fetchone()
    if not app_row:
        conn.close()
        return {"has_active_loan": False, "amount_repaid": 0.0, "remaining_balance": 0.0, "total_repayable": 0.0, "schedule": []}

    rows = conn.execute(
        "SELECT id, due_date, amount_due, amount_paid, status FROM repayments WHERE application_id = ? ORDER BY due_date ASC",
        (app_row["id"],),
    ).fetchall()
    conn.close()

    kfs = json.loads(app_row["kfs_json"]) if app_row["kfs_json"] else {}
    schedule = [dict(r) for r in rows]
    amount_repaid = round(sum(float(r["amount_paid"] or 0) for r in schedule), 2)
    schedule_due_total = round(sum(float(r["amount_due"] or 0) for r in schedule), 2)
    total_repayable = float(kfs.get("total_repayable") or schedule_due_total or app_row["optimised_loan"] or 0)
    remaining_balance = round(max(0.0, total_repayable - amount_repaid), 2)
    paid_count = sum(1 for r in schedule if r["status"] == "PAID")
    upcoming = next((r for r in schedule if r["status"] != "PAID"), None)

    return {
        "has_active_loan": True,
        "application_id": app_row["id"],
        "status": app_row["status"],
        "sanctioned_amount": float(kfs.get("sanctioned_amount") or app_row["optimised_loan"] or 0),
        "total_repayable": total_repayable,
        "amount_repaid": amount_repaid,
        "remaining_balance": remaining_balance,
        "paid_count": paid_count,
        "total_count": len(schedule),
        "next_due_date": upcoming["due_date"] if upcoming else None,
        "next_due_amount": float(upcoming["amount_due"]) if upcoming else 0.0,
        "schedule": schedule[:6],
    }


@router.get("/merchants/{merchant_id}/applications")
def merchant_applications(merchant_id: str, request: Request) -> List[Dict[str, Any]]:
    if request.headers.get("x-actor-role") == "merchant" and request.headers.get("x-actor-id") != merchant_id:
        raise HTTPException(403, "Merchant ownership mismatch")
    conn = get_connection()
    rows = conn.execute(
        """
        SELECT id, merchant_id, invoice_number, product_type, purpose,
               original_total, own_funds, requested_loan, optimised_total,
               optimised_loan, savings_amount, status, kfs_json, created_at, updated_at
        FROM credit_applications
        WHERE merchant_id = ?
        ORDER BY updated_at DESC
        """,
        (merchant_id,),
    ).fetchall()
    conn.close()
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        kfs_raw = d.pop("kfs_json", None)
        d["kfs"] = json.loads(kfs_raw) if kfs_raw else None
        out.append(d)
    return out


@router.post("/applications/{app_id}/cancel")
@atomic_command
def cancel_application(app_id: str, request: Request):
    conn = get_connection()
    lock_application(conn, app_id)
    merchant = request.headers.get("x-actor-id")
    if request.headers.get("x-actor-role") != "merchant":
        raise HTTPException(403, "Merchant required")
    app_row = conn.execute(
        "SELECT status FROM credit_applications WHERE id=? AND merchant_id=?",
        (app_id, merchant),
    ).fetchone()
    if not app_row:
        raise HTTPException(404, "Application not found")
    if app_row["status"] in ("APPROVED_PENDING_ACCEPTANCE", "PENDING_LENDER_REVIEW"):
        conn.execute("UPDATE credit_applications SET status='CANCELLED' WHERE id=? AND merchant_id=?", (app_id, merchant))
    elif app_row["status"] == "SIMULATED_DISBURSED":
        paid = conn.execute(
            "SELECT COUNT(*) FROM repayments WHERE application_id=? AND status='PAID'",
            (app_id,),
        ).fetchone()[0]
        if paid > 0:
            raise HTTPException(409, "Cooling-off exit unavailable after repayments have started")
        conn.execute("DELETE FROM repayments WHERE application_id=?", (app_id,))
        conn.execute("UPDATE credit_applications SET status='CANCELLED' WHERE id=? AND merchant_id=?", (app_id, merchant))
    else:
        raise HTTPException(409, "Application cannot be cancelled in its current state")
    conn.execute("DELETE FROM credit_reservations WHERE application_id=?",(app_id,))
    emit(conn,"credit","ApplicationCancelled",merchant,{"application_id":app_id})
    return {"id":app_id,"status":"CANCELLED"}


@router.post("/merchants/{merchant_id}/opportunities/{opportunity_id}/dismiss")
@atomic_command
def dismiss(merchant_id: str, opportunity_id: str):
    conn = get_connection()
    lock_merchant(conn,merchant_id)
    changed=conn.execute("UPDATE credit_opportunities SET status='DISMISSED',version=version+1 WHERE merchant_id=? AND id=? AND status='READY'",(merchant_id,opportunity_id))
    if not changed.rowcount:
        raise HTTPException(409,"Opportunity already inactive")
    emit(conn,"notifications","OpportunityWithdrawn",merchant_id,{"opportunity_id":opportunity_id})
    return {"status":"DISMISSED"}


@router.get("/merchants/{merchant_id}/notifications")
def notifications(merchant_id: str):
    consent=require_consent(merchant_id)
    conn=get_connection()
    try:
        rows=conn.execute("""SELECT n.event_id,n.created_at,o.id AS opportunity_id,o.evidence,o.expires_at
            FROM notification_inbox n JOIN credit_opportunities o ON n.opportunity_id=o.id
            WHERE o.merchant_id=? AND o.consent_version=? AND o.status='READY' AND o.expires_at>?
            ORDER BY n.created_at DESC LIMIT 25""",(merchant_id,consent,datetime.now(timezone.utc).isoformat())).fetchall()
        return [{**dict(row),"evidence":json.loads(row["evidence"])} for row in rows]
    finally:
        conn.close()


@router.post("/merchants/{merchant_id}/opportunities/{opportunity_id}/snooze")
@atomic_command
def snooze(merchant_id: str,opportunity_id: str):
    conn=get_connection()
    lock_merchant(conn,merchant_id)
    changed=conn.execute("""UPDATE credit_opportunities SET status='SNOOZED',snoozed_until=?,version=version+1
        WHERE merchant_id=? AND id=? AND status='READY'""",((datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),merchant_id,opportunity_id))
    if not changed.rowcount:
        raise HTTPException(409,"Opportunity inactive")
    return {"status":"SNOOZED"}


@router.post("/merchants/{merchant_id}/preferences")
@atomic_command
def preferences(merchant_id: str, enabled: bool):
    conn=get_connection()
    lock_merchant(conn,merchant_id)
    conn.execute("""INSERT INTO merchant_preferences VALUES (?,?) ON CONFLICT(merchant_id)
        DO UPDATE SET notifications_enabled=excluded.notifications_enabled""",(merchant_id,int(enabled)))
    if not enabled:
        conn.execute("UPDATE credit_opportunities SET status='DISMISSED' WHERE merchant_id=? AND status IN ('READY','SNOOZED')",(merchant_id,))
    return {"notifications_enabled":enabled}


@router.get("/stream-status")
def stream_status(request: Request):
    if request.headers.get("x-actor-role") != "admin":
        raise HTTPException(403,"Admin required")
    from .services.cache import client
    from redis import RedisError
    conn=get_connection()
    try:
        pending=conn.execute("SELECT COUNT(*) AS n FROM outbox_events WHERE published=0").fetchone()["n"]
        last=conn.execute("SELECT envelope FROM outbox_events WHERE published=1 ORDER BY version DESC LIMIT 1").fetchone()
        processed=conn.execute("SELECT consumer_name,COUNT(*) AS processed FROM consumer_inbox GROUP BY consumer_name").fetchall()
    finally:
        conn.close()
    cache=client()
    metrics={"status":"disabled"}
    if cache:
        try:
            stats=cache.info("stats")
            metrics=dict(status="connected",hits=stats["keyspace_hits"],misses=stats["keyspace_misses"])
        except RedisError:
            metrics={"status":"unavailable"}
    event=json.loads(last["envelope"]) if last else {}
    return dict(unpublished=pending,processed=[dict(r) for r in processed],cache=metrics,
        sample_published_event={k:event.get(k) for k in ("event_id","event_type","produced_at")})
