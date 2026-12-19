import csv
import io
import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field
from db import get_connection, log_audit
from .services.cashflow import analyze_cashflow
from .services.kfs import build_kfs_and_schedule

router = APIRouter(prefix="/db", tags=["database"])


class ConsentPayload(BaseModel):
    merchant_id: str
    scope: str = "PAYTM_UPI_QR_HISTORY_60D"
    granted: bool = True


class QrCsvUploadPayload(BaseModel):
    csv_text: str = Field(min_length=10, max_length=100_000)


class ApplicationCreatePayload(BaseModel):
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


class LenderDecisionPayload(BaseModel):
    decision: str  # APPROVE | ADJUST | REJECT
    adjusted_loan: Optional[float] = None
    tenure_days: Optional[int] = None
    lender_notes: str = ""
    actor_id: str = "LENDER-FINBRIDGE-01"


@router.get("/merchants")
def list_merchants() -> List[Dict[str, Any]]:
    conn = get_connection()
    rows = conn.execute("SELECT * FROM merchants ORDER BY id").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@router.get("/merchants/{merchant_id}")
def get_merchant(merchant_id: str) -> Dict[str, Any]:
    conn = get_connection()
    row = conn.execute("SELECT * FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Merchant not found")
    qr = conn.execute(
        "SELECT tx_date, inflow_amount, tx_count FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date DESC LIMIT 30",
        (merchant_id,),
    ).fetchall()
    consents = conn.execute(
        "SELECT * FROM consent_records WHERE merchant_id = ? ORDER BY granted_at DESC",
        (merchant_id,),
    ).fetchall()
    conn.close()
    return {
        "merchant": dict(row),
        "recent_qr_transactions": [dict(r) for r in reversed(qr)],
        "consents": [dict(c) for c in consents],
    }


@router.post("/merchants/{merchant_id}/qr-upload")
def upload_merchant_qr_csv(merchant_id: str, payload: QrCsvUploadPayload) -> Dict[str, Any]:
    conn = get_connection()
    row = conn.execute("SELECT id FROM merchants WHERE id = ?", (merchant_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Merchant not found")

    parsed_rows = []
    reader = csv.reader(io.StringIO(payload.csv_text.strip()))
    for raw in reader:
        if not raw or len(raw) < 2:
            continue
        date_str = raw[0].strip()
        amt_str = raw[1].strip().replace("₹", "").replace(",", "")
        try:
            inflow = float(amt_str)
        except ValueError:
            continue  # Skip header or non-numeric rows
        if inflow < 0 or inflow > 1_000_000:
            continue
        tx_cnt = 10
        if len(raw) >= 3:
            try:
                tx_cnt = max(1, int(raw[2].strip().replace(",", "")))
            except ValueError:
                tx_cnt = 10
        parsed_rows.append((merchant_id, date_str[:20], round(inflow, 2), tx_cnt))
        if len(parsed_rows) >= 365:
            break

    if len(parsed_rows) < 3:
        conn.close()
        raise HTTPException(
            status_code=400,
            detail="CSV must contain at least 3 valid rows of (date, inflow_amount[, tx_count]).",
        )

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
    conn = get_connection()
    app_id = f"APP-{datetime.now(timezone.utc).year}-{uuid.uuid4().hex[:4].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO credit_applications (
            id, merchant_id, supplier_id, invoice_number, original_total, own_funds,
            requested_loan, safe_loan_limit, optimised_total, optimised_loan, savings_amount,
            status, items_json, optimised_items_json, anomalies_json, explanation_json,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            "PENDING_LENDER_REVIEW",
            json.dumps(payload.items),
            json.dumps(payload.optimised_items),
            json.dumps(payload.anomalies),
            json.dumps(payload.explanations),
            now_iso,
            now_iso,
        ),
    )
    conn.commit()
    conn.close()
    log_audit("merchant", payload.merchant_id, "APPLICATION_CONFIRMED", "credit_application", app_id, {
        "original_total": payload.original_total,
        "optimised_loan": payload.optimised_loan,
        "savings_amount": payload.savings_amount,
    })
    return {"id": app_id, "status": "PENDING_LENDER_REVIEW", "created_at": now_iso}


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
    for r in rows:
        d = dict(r)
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
            return json.loads(existing_idem["response_json"])

    app_row = conn.execute("SELECT * FROM credit_applications WHERE id = ?", (app_id,)).fetchone()
    if not app_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Application not found")

    if app_row["status"] in ("DISBURSED", "REJECTED"):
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
                (idempotency_key, f"/db/applications/{app_id}/decide", json.dumps(res), now_iso),
            )
        conn.commit()
        conn.close()
        log_audit("lender", payload.actor_id, "LENDER_REJECTED", "credit_application", app_id, {"notes": payload.lender_notes})
        return res

    sanctioned = float(payload.adjusted_loan) if (decision == "ADJUST" and payload.adjusted_loan is not None) else float(app_row["optimised_loan"])

    cf = analyze_cashflow(app_row["merchant_id"])
    qr_rows = conn.execute(
        "SELECT inflow_amount FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date DESC LIMIT 30",
        (app_row["merchant_id"],),
    ).fetchall()
    inflow_series = [float(r["inflow_amount"]) for r in reversed(qr_rows)] or [cf.avg_daily_inflow]

    kfs, schedule = build_kfs_and_schedule(
        sanctioned_amount=sanctioned,
        avg_daily_inflow=cf.avg_daily_inflow,
        net_monthly_surplus=cf.net_monthly_surplus,
        tenure_days=payload.tenure_days,
        start_date=now,
        daily_inflow_series=inflow_series,
    )

    conn.execute(
        "UPDATE credit_applications SET status = ?, optimised_loan = ?, kfs_json = ?, lender_notes = ?, updated_at = ? WHERE id = ?",
        ("DISBURSED", sanctioned, json.dumps(kfs), payload.lender_notes or "Approved & KFS issued.", now_iso, app_id),
    )

    payout_id = f"PAY-{uuid.uuid4().hex[:5].upper()}"
    utr = f"UTR{now.strftime('%Y%m%d')}PTM{uuid.uuid4().hex[:5].upper()}"
    conn.execute(
        "INSERT INTO payouts (id, application_id, supplier_id, amount, utr_reference, status, disbursed_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (payout_id, app_id, app_row["supplier_id"] or "SUP-001", sanctioned, utr, "HELD_IN_ESCROW_COOLING_OFF", now_iso),
    )

    repay_rows = [
        (app_id, row["due_date"], row["amount_due"], 0.0, row["channel"], row["status"])
        for row in schedule
    ]
    conn.executemany(
        "INSERT INTO repayments (application_id, due_date, amount_due, amount_paid, channel, status) VALUES (?, ?, ?, ?, ?, ?)",
        repay_rows,
    )

    res = {"id": app_id, "status": "DISBURSED", "kfs": kfs, "payout_id": payout_id, "utr": utr}
    if idempotency_key:
        conn.execute(
            "INSERT OR IGNORE INTO idempotency_keys (key, endpoint, response_json, created_at) VALUES (?, ?, ?, ?)",
            (idempotency_key, f"/db/applications/{app_id}/decide", json.dumps(res), now_iso),
        )
    conn.commit()
    conn.close()
    log_audit("lender", payload.actor_id, f"LENDER_{decision}", "credit_application", app_id, {"sanctioned": sanctioned, "payout_id": payout_id, "utr": utr})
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


@router.post("/repayments/{repay_id}/simulate-pay")
def simulate_repayment(repay_id: int) -> Dict[str, Any]:
    conn = get_connection()
    row = conn.execute("SELECT * FROM repayments WHERE id = ?", (repay_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Repayment record not found")
    conn.execute(
        "UPDATE repayments SET amount_paid = amount_due, status = 'PAID' WHERE id = ?",
        (repay_id,),
    )
    conn.commit()
    conn.close()
    log_audit("system", "PAYTM_QR_SETTLEMENT", "REPAYMENT_CAPTURED", "repayment", str(repay_id), {"amount": row["amount_due"]})
    return {"id": repay_id, "status": "PAID", "amount_paid": row["amount_due"]}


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
