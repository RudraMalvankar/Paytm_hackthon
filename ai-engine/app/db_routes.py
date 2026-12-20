import csv
import io
import math
import json
import uuid
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Literal
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field, ConfigDict
from db import get_connection, log_audit
from db.database import is_postgres
from .services.anomaly import detect_anomalies
from .services.snapshots import context
from .services.snapshots import validate_snapshot
from .services.consent import require_consent, latest_consent
from .services.cashflow import analyze_cashflow, compute_affordability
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

    conn.execute("DELETE FROM qr_transactions WHERE merchant_id = ?", (merchant_id,))
    conn.executemany(
        "INSERT INTO qr_transactions (merchant_id, tx_date, inflow_amount, tx_count) VALUES (?, ?, ?, ?)",
        parsed_rows,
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


@router.post("/consent")
def record_consent(payload: ConsentPayload) -> Dict[str, Any]:
    conn = get_connection()
    cid = f"CON-{uuid.uuid4().hex[:8].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO consent_records (id, merchant_id, scope, granted, granted_at) VALUES (?, ?, ?, ?, ?)",
        (cid, payload.merchant_id, payload.scope, 1 if payload.granted else 0, now_iso),
    )
    conn.commit()
    conn.close()
    log_audit("merchant", payload.merchant_id, "CONSENT_UPDATED", "consent", cid, payload.model_dump())
    return {"id": cid, "merchant_id": payload.merchant_id, "scope": payload.scope, "granted": payload.granted, "granted_at": now_iso}


@router.post("/consent/withdraw")
def withdraw_consent(payload: ConsentPayload) -> Dict[str, Any]:
    conn = get_connection()
    cid = f"CON-{uuid.uuid4().hex[:8].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO consent_records (id, merchant_id, scope, granted, granted_at) VALUES (?, ?, ?, ?, ?)",
        (cid, payload.merchant_id, payload.scope, 0, now_iso),
    )
    conn.commit()
    conn.close()
    log_audit("merchant", payload.merchant_id, "CONSENT_WITHDRAWN", "consent", cid, {"scope": payload.scope, "granted": False})
    return {"id": cid, "merchant_id": payload.merchant_id, "scope": payload.scope, "granted": False, "withdrawn_at": now_iso}


@router.post("/applications")
def create_application(payload: ApplicationCreatePayload) -> Dict[str, Any]:
    require_consent(payload.merchant_id)
    source, saved = validate_snapshot(payload.snapshot_id, payload.merchant_id)
    if any(source[field] != getattr(payload, field) for field in ("supplier_id", "invoice_number", "own_funds", "items")):
        raise HTTPException(409, "Confirmed order differs from assessed order")
    if payload.own_funds < 0 or payload.safe_loan_limit < 0:
        raise HTTPException(422, "Amounts must be non-negative")
    try:
        items = [InvoiceItem(**item) for item in payload.items]
        cf_pre = analyze_cashflow(payload.merchant_id)
        canonical = optimize_order(items, payload.own_funds, min(payload.safe_loan_limit, compute_affordability(payload.merchant_id).recommended_safe_loan))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    for field in ("original_total", "requested_loan", "optimised_total", "optimised_loan", "savings_amount", "safe_loan_limit"):
        if abs(getattr(payload, field) - getattr(canonical, field)) > 0.001:
            raise HTTPException(409, "Order changed or totals were altered. Recalculate and confirm again.")
    payload.optimised_items = [item.model_dump() for item in canonical.optimised_items]
    payload.explanations = canonical.explanations
    conn = get_connection()
    if not is_postgres():
        conn.execute("BEGIN IMMEDIATE")
    else:
        conn.execute("SELECT id FROM merchants WHERE id = ? FOR UPDATE", (payload.merchant_id,))
    active = conn.execute("SELECT id FROM credit_applications WHERE merchant_id = ? AND status NOT IN ('REJECTED', 'CLOSED')", (payload.merchant_id,)).fetchone()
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
    app_id = f"APP-{datetime.now(timezone.utc).year}-{uuid.uuid4().hex[:4].upper()}"
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    initial_status = "PENDING_LENDER_REVIEW"
    kfs_obj = None

    if payload.auto_sanction and canonical.optimised_loan > 0:
        m_row = conn.execute("SELECT kyc_status FROM merchants WHERE id = ?", (payload.merchant_id,)).fetchone()
        if m_row and m_row["kyc_status"] == "VERIFIED":
            qr_rows = conn.execute(
                "SELECT inflow_amount FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date DESC LIMIT 30",
                (payload.merchant_id,),
            ).fetchall()
            inflow_series = [float(r["inflow_amount"]) for r in reversed(qr_rows)]
            avg_inflow = sum(inflow_series) / len(inflow_series) if inflow_series else 0.0
            if avg_inflow > 0:
                kfs_obj, schedule = build_kfs_and_schedule(
                    sanctioned_amount=canonical.optimised_loan,
                    avg_daily_inflow=avg_inflow,
                    net_monthly_surplus=cf_pre.net_monthly_surplus,
                    start_date=now,
                    daily_inflow_series=inflow_series,
                )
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
    if kfs_obj:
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


@router.get("/applications")
def list_applications() -> List[Dict[str, Any]]:
    conn = get_connection()
    rows = conn.execute(
        """
        SELECT a.*, m.name as merchant_name, m.business_name, m.kyc_status, m.credit_score,
               s.name as supplier_name, s.upi_vpa as supplier_upi
        FROM credit_applications a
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
def decide_application(
    app_id: str,
    payload: LenderDecisionPayload,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
) -> Dict[str, Any]:
    conn = get_connection()
    if idempotency_key:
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
        conn.commit()
        conn.close()
        log_audit("lender", payload.actor_id, "LENDER_REJECTED", "credit_application", app_id, {"notes": payload.lender_notes})
        return res

    sanctioned = float(payload.adjusted_loan) if (decision == "ADJUST" and payload.adjusted_loan is not None) else float(app_row["optimised_loan"])

    if decision == "ADJUST" and payload.adjusted_loan is None:
        conn.close()
        raise HTTPException(422, "Adjusted amount required")
    if sanctioned <= 0 or sanctioned > app_row["optimised_loan"]:
        conn.close()
        raise HTTPException(409, "Amount exceeds confirmed financing need")
    if sanctioned != app_row["optimised_loan"]:
        conn.close()
        raise HTTPException(409, "Changed financing requires a revised merchant order")
    aff = compute_affordability(app_row["merchant_id"])
    cf = analyze_cashflow(app_row["merchant_id"])
    tenure = payload.tenure_days or aff.recommended_tenure_days
    if aff.eligibility_status != "ELIGIBLE_FOR_REVIEW" or sanctioned > max_safe_loan_for_tenure(cf.net_monthly_surplus, tenure):
        conn.close()
        raise HTTPException(409, "Current affordability does not support these terms")
    qr_rows = conn.execute(
        "SELECT inflow_amount FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date DESC LIMIT 30",
        (app_row["merchant_id"],),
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

    kfs["assessment_context"] = context(app_row["merchant_id"])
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
def simulate_repayment(repay_id: int, payload: Optional[RepaymentEvent] = None):
    conn = get_connection()
    if not is_postgres():
        conn.execute("BEGIN IMMEDIATE")
    row = conn.execute("SELECT * FROM repayments WHERE id = ?" + (" FOR UPDATE" if is_postgres() else ""), (repay_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Repayment record not found")
    app = conn.execute("SELECT status FROM credit_applications WHERE id = ?", (row["application_id"],)).fetchone()
    if app["status"] not in ("DISBURSED", "SIMULATED_DISBURSED", "REPAYING", "CLOSED"):
        conn.close()
        raise HTTPException(409, "Payout has not been released")
    amount = payload.amount if payload else round(row["amount_due"] - row["amount_paid"], 2)
    event_id = payload.event_id if payload else f"full-payment-{repay_id}"
    prior = conn.execute("SELECT * FROM repayment_events WHERE event_id = ?", (event_id,)).fetchone()
    if prior:
        conn.close()
        if prior["repayment_id"] != repay_id or payload and prior["amount"] != amount:
            raise HTTPException(409, "Payment event reused with different values")
        return {"id": repay_id, "status": row["status"], "amount_paid": row["amount_paid"]}
    balance = round(row["amount_due"] - row["amount_paid"], 2)
    if amount > balance:
        conn.close()
        raise HTTPException(422, "Payment exceeds outstanding balance")
    paid = round(row["amount_paid"] + amount, 2)
    status = "PAID" if paid == row["amount_due"] else "SHORTFALL"
    conn.execute("INSERT INTO repayment_events VALUES (?, ?, ?, ?)", (event_id, repay_id, amount, datetime.now(timezone.utc).isoformat()))
    conn.execute("UPDATE repayments SET amount_paid = ?, status = ? WHERE id = ?", (paid, status, repay_id))
    conn.commit()
    conn.close()
    log_audit("system", "SIMULATED_SETTLEMENT", "REPAYMENT_CAPTURED", "repayment", str(repay_id), {"amount": amount, "event_id": event_id})
    return {"id": repay_id, "status": status, "amount_paid": paid, "balance": round(row["amount_due"] - paid, 2)}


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
def application_detail(app_id: str, request: Request):
    conn = get_connection()
    row = conn.execute("SELECT * FROM credit_applications WHERE id = ?", (app_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(404, "Application not found")
    if request.headers.get("x-actor-role") == "merchant" and request.headers.get("x-actor-id") != row["merchant_id"]:
        raise HTTPException(403, "Merchant ownership mismatch")
    return {"id": app_id, "status": row["status"], "kfs": json.loads(row["kfs_json"]) if row["kfs_json"] else None}


@router.post("/applications/{app_id}/accept")
def accept_terms(app_id: str, request: Request):
    if request.headers.get("x-actor-role") != "merchant":
        raise HTTPException(403, "Merchant acceptance required")
    conn = get_connection()
    row = conn.execute("SELECT * FROM credit_applications WHERE id = ?", (app_id,)).fetchone()
    if not row or row["merchant_id"] != request.headers.get("x-actor-id"):
        conn.close()
        raise HTTPException(403, "Merchant ownership mismatch")
    if row["status"] == "SIMULATED_DISBURSED":
        conn.close()
        return {"id": app_id, "status": "SIMULATED_DISBURSED"}
    require_consent(row["merchant_id"])
    terms = json.loads(row["kfs_json"] or "{}")
    supplier = conn.execute("SELECT verified FROM suppliers WHERE id = ?", (row["supplier_id"],)).fetchone()
    if terms.get("assessment_context") != context(row["merchant_id"]) or not supplier or not supplier["verified"]:
        conn.close()
        raise HTTPException(409, "Financial data or supplier changed. New review required")
    now = datetime.now(timezone.utc).isoformat()
    updated = conn.execute("UPDATE credit_applications SET status = 'SIMULATED_DISBURSED', updated_at = ? WHERE id = ? AND status = 'APPROVED_PENDING_ACCEPTANCE'", (now, app_id))
    if updated.rowcount != 1:
        conn.close()
        raise HTTPException(409, "No final terms awaiting acceptance")
    conn.execute("INSERT INTO payouts (id, application_id, supplier_id, amount, utr_reference, status, disbursed_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("PAY-" + uuid.uuid4().hex, app_id, row["supplier_id"], row["optimised_loan"], "SIM-" + uuid.uuid4().hex, "SIMULATED_DISBURSED", now))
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
