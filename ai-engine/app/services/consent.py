from fastapi import HTTPException
from db.database import get_connection

SCOPE = "PAYTM_UPI_QR_HISTORY_60D"


def latest_consent(merchant_id):
    conn = get_connection()
    try:
        return conn.execute("SELECT * FROM consent_records WHERE merchant_id = ? AND scope = ? ORDER BY granted_at DESC, id DESC LIMIT 1", (merchant_id, SCOPE)).fetchone()
    finally:
        conn.close()


def require_consent(merchant_id):
    record = latest_consent(merchant_id)
    if not record or not record["granted"]:
        raise HTTPException(403, "Current merchant consent is required")
    return record["id"]
