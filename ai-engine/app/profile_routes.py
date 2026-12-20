import json
from fastapi import APIRouter
from db.database import get_connection
from .services.cache import summary
from .services.consent import require_consent

router = APIRouter()

@router.get("/db/merchants/{merchant_id}/profiles")
def profiles(merchant_id: str):
    consent = require_consent(merchant_id)
    conn = get_connection()
    try:
        response = {}
        for name, table in (("financial","merchant_financial_profiles"),("procurement","merchant_procurement_profiles")):
            row = conn.execute(f"SELECT version FROM {table} WHERE merchant_id=? AND consent_version=?", (merchant_id,consent)).fetchone()
            if not row:
                response[name] = None
                continue
            version = row["version"]
            def load():
                item = conn.execute(f"SELECT summary FROM {table} WHERE merchant_id=? AND consent_version=? AND version=?",
                    (merchant_id,consent,version)).fetchone()
                return {"version":version,**json.loads(item["summary"])} if item else None
            response[name] = summary(f"sb:v1:{merchant_id}:{consent}:{name}:{version}",load)
    finally:
        conn.close()
    if require_consent(merchant_id) != consent:
        return {"financial":None,"procurement":None}
    return response

