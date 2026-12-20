"""Compose entry points for relay, insight projection, scheduling and inbox delivery."""
import json
import os
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from confluent_kafka import Consumer, Producer, KafkaException
from db.database import transaction, lock_merchant
from .events import emit
from .services.consent import SCOPE

BROKER = os.getenv("KAFKA_BOOTSTRAP_SERVERS","kafka:9092")


def publish(producer,topic,key,value):
    errors = []
    producer.produce(topic,key=key,value=value,on_delivery=lambda error,msg: errors.append(error) if error else None)
    if producer.flush(10) or errors:
        raise RuntimeError("Kafka acknowledgement unavailable")


def relay(producer):
    with transaction() as conn:
        rows = conn.execute("""SELECT * FROM outbox_events WHERE published=0 ORDER BY merchant_id,version
            LIMIT 64 FOR UPDATE""").fetchall()
        for row in rows:
            publish(producer,row["topic"],row["merchant_id"],row["envelope"])
            conn.execute("UPDATE outbox_events SET published=1 WHERE event_id=?", (row["event_id"],))
        return len(rows)


def authorised(conn,merchant,consent):
    row = conn.execute("""SELECT id,granted FROM consent_records WHERE merchant_id=? AND scope=?
        ORDER BY granted_at DESC,id DESC LIMIT 1""",(merchant,SCOPE)).fetchone()
    return row and row["granted"] and row["id"]==consent


def opportunity(conn,merchant,consent,reason,version):
    from .services.cashflow import compute_affordability
    from .db_routes import expire_reservations
    expire_reservations(conn,merchant)
    if conn.execute("""SELECT id FROM credit_applications WHERE merchant_id=?
        AND status NOT IN ('CLOSED','REJECTED','CANCELLED','EXPIRED') LIMIT 1""",(merchant,)).fetchone():
        return
    preference=conn.execute("SELECT notifications_enabled FROM merchant_preferences WHERE merchant_id=?",(merchant,)).fetchone()
    if preference and not preference["notifications_enabled"]:
        return
    profile = conn.execute("SELECT summary FROM merchant_financial_profiles WHERE merchant_id=? AND consent_version=?",(merchant,consent)).fetchone()
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    if not profile:
        return
    snapshot=json.loads(profile["summary"])
    if snapshot["as_of"]!=today.isoformat() or snapshot["observed_days"]<45:
        return
    assessment = compute_affordability(merchant)
    if assessment.recommended_safe_loan<=0:
        return
    key=f"{merchant}/{consent}/{today}"
    prior=conn.execute("SELECT * FROM credit_opportunities WHERE dedupe_key=?",(key,)).fetchone()
    if prior:
        evidence=json.loads(prior["evidence"])
        if prior["status"]=="READY" and reason not in evidence["reasons"]:
            if reason.startswith("QR receipts"):
                evidence["reasons"]=[r for r in evidence["reasons"] if not r.startswith("QR receipts")]
            evidence["reasons"].append(reason)
            evidence.update(assessed_at=datetime.now(timezone.utc).isoformat(),
                recommended_safe_loan=assessment.recommended_safe_loan,recommended_tenure_days=assessment.recommended_tenure_days)
            conn.execute("UPDATE credit_opportunities SET evidence=?,version=version+1 WHERE id=?", (json.dumps(evidence),prior["id"]))
        return
    ident=str(uuid.uuid4())
    now=datetime.now(timezone.utc)
    evidence=dict(reasons=[reason],assessed_at=now.isoformat(),recommended_safe_loan=assessment.recommended_safe_loan,
        recommended_tenure_days=assessment.recommended_tenure_days)
    conn.execute("INSERT INTO credit_opportunities(id,merchant_id,consent_version,version,evidence,status,expires_at,dedupe_key) VALUES (?,?,?,?,?,'READY',?,?)",
        (ident,merchant,consent,version,json.dumps(evidence),(now+timedelta(days=1)).isoformat(),key))
    emit(conn,"opportunity","OpportunityCandidateDetected",merchant,{"opportunity_id":ident},consent)
    emit(conn,"notifications","CreditOpportunityReady",merchant,{"opportunity_id":ident},consent)


def project(conn,e):
    merchant,consent,version=e["merchant_id"],e["consent_version"],e["source_version"]
    kind,p=e["event_type"],e["payload"]
    lock_merchant(conn,merchant)
    if not authorised(conn,merchant,consent):
        return
    if kind=="CreditOpportunityReady":
        conn.execute("INSERT OR IGNORE INTO notification_inbox VALUES (?,?,?,?)",
            (e["event_id"],merchant,p["opportunity_id"],e["produced_at"]))
    elif kind=="PurchaseIntentDetected":
        today=datetime.now(ZoneInfo("Asia/Kolkata")).date()
        conn.execute("""INSERT INTO scheduled_signals VALUES (?,?,?,?,?)
            ON CONFLICT(merchant_id,reason) DO UPDATE SET due_at=excluded.due_at,expires_at=excluded.expires_at,
            consent_version=excluded.consent_version""",(merchant,consent,"Supplier quotation or purchase intent",
            today.isoformat(),(today+timedelta(days=1)).isoformat()))
        opportunity(conn,merchant,consent,"Supplier quotation or purchase intent",version)
    elif kind=="MerchantFinancialProfileUpdated":
        result=conn.execute("""INSERT INTO merchant_financial_profiles VALUES (?,?,?,?) ON CONFLICT(merchant_id)
            DO UPDATE SET version=excluded.version,summary=excluded.summary,consent_version=excluded.consent_version
            WHERE merchant_financial_profiles.version<excluded.version""",(merchant,version,consent,json.dumps(p)))
        if result.rowcount and p.get("qr_trend_pct",0)>=float(os.getenv("QR_TREND_THRESHOLD","10")):
            opportunity(conn,merchant,consent,"QR receipts rose %.1f%% against the preceding 28 days"%p["qr_trend_pct"],version)
    elif kind=="ProcurementProfileUpdated":
        conn.execute("""INSERT INTO merchant_procurement_profiles VALUES (?,?,?,?,?) ON CONFLICT(merchant_id)
            DO UPDATE SET version=excluded.version,summary=excluded.summary,next_due_at=excluded.next_due_at,
            consent_version=excluded.consent_version WHERE merchant_procurement_profiles.version<excluded.version""",
            (merchant,version,consent,json.dumps(p),p.get("next_due_at")))
    elif kind=="LoanClosed":
        opportunity(conn,merchant,consent,"Repayment complete. Review current eligibility",version)


def schedule():
    today=datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()
    with transaction() as conn:
        now=datetime.now(timezone.utc).isoformat()
        conn.execute("UPDATE credit_opportunities SET status='EXPIRED' WHERE status IN ('READY','SNOOZED') AND expires_at<=?",(now,))
        conn.execute("UPDATE credit_opportunities SET status='READY',version=version+1 WHERE status='SNOOZED' AND snoozed_until<=?",(now,))
        conn.execute("DELETE FROM scheduled_signals WHERE expires_at<?",(today,))
        reminders=conn.execute("""SELECT * FROM scheduled_signals WHERE due_at<=? ORDER BY due_at LIMIT 64""",(today,)).fetchall()
        for item in reminders:
            merchant=item["merchant_id"]
            lock_merchant(conn,merchant)
            if authorised(conn,merchant,item["consent_version"]):
                opportunity(conn,merchant,item["consent_version"],item["reason"],1)
                if conn.execute("SELECT id FROM credit_opportunities WHERE dedupe_key=?",
                    (f"{merchant}/{item['consent_version']}/{today}",)).fetchone():
                    conn.execute("DELETE FROM scheduled_signals WHERE merchant_id=? AND reason=?",(merchant,item["reason"]))
        rows=conn.execute("""SELECT merchant_id FROM merchant_procurement_profiles WHERE next_due_at<=?
            ORDER BY next_due_at LIMIT 64""",(today,)).fetchall()
        for item in rows:
            merchant=item["merchant_id"]
            lock_merchant(conn,merchant)
            row=conn.execute("SELECT * FROM merchant_procurement_profiles WHERE merchant_id=? AND next_due_at<=?",(merchant,today)).fetchone()
            if row and authorised(conn,merchant,row["consent_version"]):
                opportunity(conn,merchant,row["consent_version"],"Restock due from confirmed order history",row["version"])
                conn.execute("UPDATE merchant_procurement_profiles SET next_due_at=NULL WHERE merchant_id=?",(merchant,))


def consume(role,producer):
    consumer=Consumer({"bootstrap.servers":BROKER,"group.id":"stockbridge-"+role+"-v1",
        "enable.auto.commit":False,"auto.offset.reset":"earliest"})
    topics=["notifications"] if role=="notifications" else ["insights","credit"]
    consumer.subscribe(["stockbridge."+t+".v1" for t in topics])
    try:
        while True:
            msg=consumer.poll(1)
            if msg is None:
                continue
            if msg.error():
                raise KafkaException(msg.error())
            try:
                e=json.loads(msg.value())
                uuid.UUID(e["event_id"])
                if e["schema_version"]!=1 or msg.key().decode()!=e["merchant_id"]:
                    raise ValueError("Invalid envelope")
                with transaction() as conn:
                    inserted=conn.execute("INSERT OR IGNORE INTO consumer_inbox VALUES (?,?)",(role,e["event_id"]))
                    if inserted.rowcount:
                        project(conn,e)
            except (ValueError,KeyError,TypeError,AttributeError):
                publish(producer,"stockbridge.deadletter.v1",role,json.dumps(dict(topic=msg.topic(),offset=msg.offset(),reason="invalid_event")))
            consumer.commit(message=msg,asynchronous=False)
    finally:
        consumer.close()


def main(role):
    producer=Producer({"bootstrap.servers":BROKER,"enable.idempotence":True,"message.timeout.ms":8000})
    while True:
        try:
            if role=="relay":
                if not relay(producer):
                    time.sleep(.25)
            elif role=="scheduler":
                schedule()
                time.sleep(10)
            else:
                consume(role,producer)
        except Exception as error:
            print(json.dumps({"worker":role,"error":type(error).__name__}),flush=True)
            time.sleep(2)

if __name__=="__main__":
    main(sys.argv[1])

