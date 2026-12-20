"""Internal, versioned events. Publishers supply typed payloads, never request bodies."""
import json
import uuid
from datetime import datetime, timezone

from .services.consent import SCOPE


def emit(conn, channel, kind, merchant, payload, consent=None):
    if consent is None:
        record = conn.execute("""SELECT id,granted FROM consent_records WHERE merchant_id=? AND scope=?
            ORDER BY granted_at DESC,id DESC LIMIT 1""",(merchant,SCOPE)).fetchone()
        consent = record["id"] if record and record["granted"] else ""
    version = conn.execute("""INSERT INTO stream_versions VALUES (?,1)
        ON CONFLICT(merchant_id) DO UPDATE SET version=stream_versions.version+1 RETURNING version""",
        (merchant,)).fetchone()["version"]
    epoch = conn.execute("SELECT MAX(version) AS epoch FROM outbox_events WHERE merchant_id=? AND topic='stockbridge.consent.v1'", (merchant,)).fetchone()["epoch"]
    event_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    envelope = dict(event_id=event_id, correlation_id=event_id, merchant_id=merchant,
        schema_version=1, source_version=version, consent_epoch=version if channel=="consent" else epoch or 0, event_type=kind, occurred_at=now,
        produced_at=now, consent_version=consent, source="synthetic_demo", payload=payload)
    conn.execute("INSERT INTO outbox_events VALUES (?,?,?,?,?,0)",
        (event_id,merchant,version,"stockbridge."+channel+".v1",json.dumps(envelope)))
    return envelope

