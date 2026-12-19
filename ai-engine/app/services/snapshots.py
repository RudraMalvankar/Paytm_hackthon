import json
from hashlib import sha256
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from db.database import get_connection
from .consent import require_consent
from .policy import POLICY_VERSION


def context(merchant_id):
    conn = get_connection()
    try:
        merchant = dict(conn.execute("SELECT * FROM merchants WHERE id = ?", (merchant_id,)).fetchone())
        rows = [dict(r) for r in conn.execute("SELECT tx_date, inflow_amount, tx_count FROM qr_transactions WHERE merchant_id = ? ORDER BY tx_date", (merchant_id,)).fetchall()]
        return sha256(json.dumps([merchant, rows], sort_keys=True).encode()).hexdigest()
    finally:
        conn.close()


def save_snapshot(request, result):
    merchant_id = request.merchant_id
    consent = require_consent(merchant_id)
    snapshot_id = "ASSESS-" + uuid.uuid4().hex
    conn = get_connection()
    conn.execute("INSERT INTO order_snapshots VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (snapshot_id, merchant_id, consent, POLICY_VERSION,
         (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat(),
         request.model_dump_json(), result.model_dump_json(), context(merchant_id)))
    conn.commit()
    conn.close()
    return snapshot_id


def validate_snapshot(snapshot_id, merchant_id):
    conn = get_connection()
    row = conn.execute("SELECT * FROM order_snapshots WHERE id = ? AND merchant_id = ?", (snapshot_id, merchant_id)).fetchone()
    conn.close()
    if not row or row["policy_version"] != POLICY_VERSION or row["expires_at"] < datetime.now(timezone.utc).isoformat() or row["consent_id"] != require_consent(merchant_id) or row["context_json"] != context(merchant_id):
        raise HTTPException(409, "Assessment expired or data changed. Recalculate the order.")
    return json.loads(row["request_json"]), json.loads(row["result_json"])
