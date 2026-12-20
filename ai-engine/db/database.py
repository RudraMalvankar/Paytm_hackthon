import hashlib
import json
import os
from contextvars import ContextVar
from functools import wraps
import threading
from contextlib import contextmanager
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

_PG_POOL = None
_POOL_LOCK = threading.Lock()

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
            self._conn.rollback()
        finally:
            _PG_POOL.putconn(self._conn)


_command_connection = ContextVar("command_connection", default=None)


class BorrowedConnection:
    """The command owns commit and close across nested service calls."""
    def __init__(self, conn):
        self.execute = conn.execute
        self.executemany = conn.executemany

    def commit(self):
        pass

    def close(self):
        pass


def atomic_command(func):
    @wraps(func)
    def run(*args, **kwargs):
        with transaction() as conn:
            token = _command_connection.set(BorrowedConnection(conn))
            try:
                return func(*args, **kwargs)
            finally:
                _command_connection.reset(token)
    return run


def get_connection() -> Any:
    if borrowed := _command_connection.get():
        return borrowed
    global _PG_POOL
    if is_postgres():
        from psycopg_pool import ConnectionPool
        from psycopg.rows import dict_row
        with _POOL_LOCK:
            if _PG_POOL is None:
                _PG_POOL = ConnectionPool(_get_database_url(), min_size=1,
                    max_size=int(os.getenv("DB_POOL_SIZE", "12")), timeout=5, open=True,
                    check=ConnectionPool.check_connection,
                    kwargs={"row_factory": dict_row})
        return PgConnectionWrapper(_PG_POOL.getconn())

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
    else:
        with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
            conn.executescript(f.read())
        conn.execute("BEGIN IMMEDIATE")
    try:
        if is_postgres():
            conn.execute("SELECT pg_advisory_xact_lock(72804)")
        conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations(version TEXT PRIMARY KEY)")
        for migration in sorted((SCHEMA_PATH.parent / "migrations").glob("*.sql")):
            if migration.name.endswith(".postgres.sql") and not is_postgres():
                continue
            if not conn.execute("SELECT version FROM schema_migrations WHERE version=?", (migration.name,)).fetchone():
                for statement in migration.read_text().split(";"):
                    if statement.strip():
                        conn.execute(statement)
                conn.execute("INSERT INTO schema_migrations VALUES (?)", (migration.name,))
        conn.commit()
    finally:
        conn.close()


@contextmanager
def transaction():
    conn = get_connection()
    try:
        if not is_postgres():
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    finally:
        conn.close()


def lock_merchant(conn, merchant_id):
    suffix = " FOR UPDATE" if is_postgres() else ""
    return conn.execute("SELECT id FROM merchants WHERE id=?" + suffix, (merchant_id,)).fetchone()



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
    if is_postgres():
        conn.execute("SELECT pg_advisory_xact_lock(72805)")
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
