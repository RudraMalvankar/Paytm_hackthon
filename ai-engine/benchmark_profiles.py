"""Measure an indexed PostgreSQL projection read on connection-local synthetic tables."""
import os
import random
import time
import psycopg

def main():
    rng=random.Random(20)
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        conn.execute("CREATE TEMP TABLE bench_profiles (merchant_id TEXT PRIMARY KEY, summary JSONB NOT NULL)")
        previous=0
        for size in (1000,10000,100000):
            conn.execute("""INSERT INTO bench_profiles SELECT 'M-'||i,jsonb_build_object('observed_days',60,
                'mean_60_paise',360000,'qr_trend_pct',12) FROM generate_series(%s::integer,%s::integer) i""",(previous+1,size))
            conn.execute("ANALYZE bench_profiles")
            timings=[]
            for _ in range(500):
                merchant="M-"+str(rng.randint(1,size))
                start=time.perf_counter()
                conn.execute("SELECT summary FROM bench_profiles WHERE merchant_id=%s",(merchant,)).fetchone()
                timings.append((time.perf_counter()-start)*1000)
            timings.sort()
            storage=conn.execute("SELECT pg_total_relation_size('bench_profiles')").fetchone()[0]
            print(f"{size} rows, {storage} bytes, {500000/sum(timings):.0f} serial reads/s, "
                  f"p50 {timings[249]:.3f} ms, p95 {timings[474]:.3f} ms, p99 {timings[494]:.3f} ms")
            previous=size
        for row in conn.execute("EXPLAIN SELECT summary FROM bench_profiles WHERE merchant_id='M-104'"):
            print(row[0])
if __name__=="__main__":
    main()

