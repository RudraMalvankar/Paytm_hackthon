"""Replay a synthetic business day through the authenticated API inside Compose."""
from datetime import datetime,timedelta
import os
import time
from zoneinfo import ZoneInfo
import httpx
from db.database import get_connection

def main():
    today=datetime.now(ZoneInfo("Asia/Kolkata")).date()
    source=time.time_ns()//1000000
    with httpx.Client(base_url=os.getenv("DEMO_API_URL","http://localhost:8000"),headers={"X-Internal-Token":"local-demo-internal-token",
        "X-Actor-Role":"admin","X-Actor-Id":"DEMO-PUBLISHER"}) as client:
        for merchant,days,base in [("M-RAMESH-001",60,360000),("M-SUNITA-002",60,0),("M-VIKRAM-003",5,200000)]:
            client.post("/db/consent",json={"merchant_id":merchant}).raise_for_status()
            for age in range(days,0,-1):
                common=dict(merchant_id=merchant,business_date=(today-timedelta(days=age)).isoformat(),source_version=source)
                amount=base if age>7 else base*3//2
                client.post("/db/signals",json=dict(common,event_type="DailyQrAggregateUpserted",
                    amount_paise=amount,tx_count=70 if amount else 0)).raise_for_status()
            if merchant=="M-RAMESH-001":
                for age in (22,15,8):
                    client.post("/db/signals",json=dict(common,event_type="PurchaseOrderConfirmed",
                        business_date=(today-timedelta(days=age)).isoformat(),order_id=f"ORD-DEMO-{age}",
                        supplier_id="SUP-001",lines=[dict(id="rice",name="Rice bag",qty=2,unit_price=1250,total=2500)],amount_paise=250000)).raise_for_status()
                client.post("/db/signals",json=dict(common,event_type="DailyQrAggregateUpserted",
                    business_date=(today-timedelta(days=4)).isoformat(),source_version=source+1,
                    amount_paise=base*2,tx_count=120)).raise_for_status()
            if merchant=="M-VIKRAM-003":
                client.post("/db/consent/withdraw",json={"merchant_id":merchant}).raise_for_status()
        for _ in range(120):
            conn=get_connection()
            try:
                row=conn.execute("""SELECT n.created_at,o.evidence FROM notification_inbox n
                    JOIN credit_opportunities o ON o.id=n.opportunity_id
                    WHERE o.status='READY' AND o.merchant_id='M-RAMESH-001' LIMIT 1""").fetchone()
            finally:
                conn.close()
            if row:
                print(dict(row))
                return
            time.sleep(1)
        raise RuntimeError("No current notification after 120 seconds. Check worker logs and Flink checkpoints.")

if __name__=="__main__":
    main()

