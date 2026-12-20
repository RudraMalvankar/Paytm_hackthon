import hashlib
import json
import os
import queue
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

_PG_POOL: queue.LifoQueue = queue.LifoQueue(maxsize=8)

DB_PATH = Path(os.environ.get("STOCKBRIDGE_DB_PATH", Path(__file__).parent / "stockbridge.db"))
SCHEMA_PATH = Path(__file__).parent / "schema.sql"
POSTGRES_SCHEMA_PATH = Path(__file__).parent / "schema_postgres.sql"


def _get_database_url() -> str:
    return os.environ.get("DATABASE_URL", "").strip()


def is_postgres() -> bool:
    url = _get_database_url()
    return url.startswith("postgres://") or url.startswith("postgresql://")


def _translate_sql_for_postgres(sql: str) -> str:
    out = sql.replace("?", "%s")
    if "INSERT OR IGNORE INTO" in out.upper():
        out = re.sub(r"INSERT\s+OR\s+IGNORE\s+INTO", "INSERT INTO", out, flags=re.IGNORECASE)
        out = out.rstrip().rstrip(";") + " ON CONFLICT DO NOTHING"
    return out


class PgConnectionWrapper:
    """Thin wrapper around psycopg connection matching sqlite3.Connection's execute/executemany API."""

    def __init__(self, conn: Any) -> None:
        self._conn = conn
        self._closed = False

    def execute(self, sql: str, params: Iterable[Any] = ()) -> Any:
        pg_sql = _translate_sql_for_postgres(sql)
        cur = self._conn.cursor()
        cur.execute(pg_sql, tuple(params))
        return cur

    def executemany(self, sql: str, seq_of_params: Iterable[Iterable[Any]]) -> Any:
        pg_sql = _translate_sql_for_postgres(sql)
        cur = self._conn.cursor()
        cur.executemany(pg_sql, [tuple(p) for p in seq_of_params])
        return cur

    def commit(self) -> None:
        self._conn.commit()

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            if not self._conn.closed and not self._conn.broken:
                self._conn.rollback()
                _PG_POOL.put_nowait(self._conn)
            else:
                self._conn.close()
        except Exception:
            try:
                self._conn.close()
            except Exception:
                pass


def get_connection() -> Any:
    """Return a pooled PostgreSQL (Neon) connection when DATABASE_URL is set, otherwise SQLite."""
    if is_postgres():
        import psycopg
        from psycopg.rows import dict_row

        while not _PG_POOL.empty():
            try:
                pooled = _PG_POOL.get_nowait()
                if not pooled.closed and not pooled.broken:
                    try:
                        pooled.execute("SELECT 1")
                        pooled.rollback()
                        return PgConnectionWrapper(pooled)
                    except Exception:
                        try:
                            pooled.close()
                        except Exception:
                            pass
            except queue.Empty:
                break

        conn = psycopg.connect(_get_database_url(), row_factory=dict_row)
        return PgConnectionWrapper(conn)

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initialize database tables from schema_postgres.sql (Neon) or schema.sql (SQLite)."""
    conn = get_connection()
    if is_postgres():
        with open(POSTGRES_SCHEMA_PATH, "r", encoding="utf-8") as f:
            statements = [s.strip() for s in f.read().split(";") if s.strip()]
        for stmt in statements:
            conn.execute(stmt)
        for alter in (
            "ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS prev_hash TEXT NOT NULL DEFAULT 'GENESIS'",
            "ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS entry_hash TEXT NOT NULL DEFAULT ''",
        ):
            conn.execute(alter)
        conn.commit()
        conn.close()
        return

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
    """Append a hash-chained, append-only audit log entry with write-time PII masking."""
    masked_details = mask_pii(details)
    details_json = json.dumps(masked_details, sort_keys=True)
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    prev_row = conn.execute("SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1").fetchone()
    prev_hash = (prev_row["entry_hash"] if prev_row and prev_row["entry_hash"] else "GENESIS")
    raw_chain = f"{prev_hash}|{actor_role}|{actor_id}|{action}|{entity_type}|{entity_id}|{details_json}|{now_iso}"
    entry_hash = hashlib.sha256(raw_chain.encode("utf-8")).hexdigest()[:16]
    conn.execute(
        """
        INSERT INTO audit_logs (actor_role, actor_id, action, entity_type, entity_id, details_json, prev_hash, entry_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            actor_role,
            actor_id,
            action,
            entity_type,
            entity_id,
            details_json,
            prev_hash,
            entry_hash,
            now_iso,
        ),
    )
    conn.commit()
    conn.close()
