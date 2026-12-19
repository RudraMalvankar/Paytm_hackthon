import json
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DB_PATH = Path(os.environ.get("STOCKBRIDGE_DB_PATH", Path(__file__).parent / "stockbridge.db"))
SCHEMA_PATH = Path(__file__).parent / "schema.sql"


def get_connection() -> sqlite3.Connection:
    """Return a SQLite connection with row_factory enabled."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initialize database tables from schema.sql."""
    conn = get_connection()
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        conn.executescript(f.read())
    conn.commit()
    conn.close()


PII_KEYS = {"phone", "mobile", "gstin", "upi_vpa", "vpa", "email", "pan", "aadhaar"}


def _mask_string(val: str) -> str:
    if len(val) <= 4:
        return "****"
    return f"{val[:2]}{'*' * (len(val) - 4)}{val[-2:]}"


def mask_pii(obj: Any) -> Any:
    """Recursively mask PII fields and inline phone/VPA patterns before persisting audit logs."""
    if isinstance(obj, dict):
        masked = {}
        for k, v in obj.items():
            if k.lower() in PII_KEYS and isinstance(v, str):
                masked[k] = _mask_string(v)
            else:
                masked[k] = mask_pii(v)
        return masked
    if isinstance(obj, list):
        return [mask_pii(item) for item in obj]
    if isinstance(obj, str):
        # Mask Indian mobile numbers (+91-XXXXX-XXXXX or 10-digit) and UPI VPAs
        obj = re.sub(r"(\+91[-\s]?)?\d{5}[-\s]?\d{5}", lambda m: _mask_string(m.group(0)), obj)
        obj = re.sub(r"\b[\w.\-]+@[\w.\-]+\b", lambda m: _mask_string(m.group(0)), obj)
    return obj


def log_audit(
    actor_role: str,
    actor_id: str,
    action: str,
    entity_type: str,
    entity_id: str,
    details: dict,
) -> None:
    """Append an append-only audit log entry with write-time PII masking."""
    masked_details = mask_pii(details)
    conn = get_connection()
    conn.execute(
        """
        INSERT INTO audit_logs (actor_role, actor_id, action, entity_type, entity_id, details_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            actor_role,
            actor_id,
            action,
            entity_type,
            entity_id,
            json.dumps(masked_details),
            datetime.now(timezone.utc).isoformat(),
        ),
    )
    conn.commit()
    conn.close()
