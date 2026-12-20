import json
import math
from datetime import datetime, timedelta, timezone
from .database import get_connection, init_db


def seed_database() -> None:
    """Seed realistic Paytm StockBridge AI demo data if empty."""
    init_db()
    conn = get_connection()
    existing = conn.execute("SELECT COUNT(*) as cnt FROM merchants").fetchone()["cnt"]
    if existing > 0:
        conn.close()
        return

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    merchants = [
        (
            "M-RAMESH-001",
            "Ramesh Gupta",
            "Ramesh Kirana & General Store",
            "Kirana & Grocery",
            "Pune, Maharashtra",
            "+91-98201-44510",
            "hi",
            10000.0,
            8000.0,
            1800.0,
            2200.0,
            "VERIFIED",
            728,
            now_iso,
        ),
        (
            "M-SUNITA-002",
            "Sunita Deshmukh",
            "Deshmukh Supermart",
            "Grocery & Household",
            "Nashik, Maharashtra",
            "+91-97650-33219",
            "mr",
            15000.0,
            10500.0,
            2400.0,
            3000.0,
            "VERIFIED",
            745,
            now_iso,
        ),
        (
            "M-VIKRAM-003",
            "Vikram Nair",
            "Nair Provision & Dairy",
            "Dairy & Bakery",
            "Coimbatore, Tamil Nadu",
            "+91-94431-88902",
            "ta",
            6000.0,
            6500.0,
            1500.0,
            4500.0,
            "PENDING_KYC",
            665,
            now_iso,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO merchants (
            id, name, business_name, category, city, phone, preferred_language,
            cash_in_hand, monthly_rent, monthly_utilities, existing_emi, kyc_status, credit_score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        merchants,
    )

    # Seed 60 days of consented Paytm UPI QR inflows for each merchant
    qr_rows = []
    profiles = {
        "M-RAMESH-001": (3150.0, 420.0, 28),
        "M-SUNITA-002": (4400.0, 510.0, 39),
        "M-VIKRAM-003": (2100.0, 490.0, 19),
    }
    for m_id, (base, amp, base_cnt) in profiles.items():
        for days_ago in range(60, 0, -1):
            d = (now - timedelta(days=days_ago)).strftime("%Y-%m-%d")
            # Deterministic wave + weekend boost
            wave = math.sin(days_ago * 0.45) * amp + (350.0 if days_ago % 7 in (0, 6) else 0.0)
            inflow = round(max(900.0, base + wave), 2)
            cnt = max(8, base_cnt + int(wave / 90))
            qr_rows.append((m_id, d, inflow, cnt))

    conn.executemany(
        "INSERT INTO qr_transactions (merchant_id, tx_date, inflow_amount, tx_count) VALUES (?, ?, ?, ?)",
        qr_rows,
    )

    suppliers = [
        ("SUP-001", "Shree Ganesh Agro Distributors", "27AABCS1429B1ZS", "Staples & Oil", 1, "ganeshagro@paytm"),
        ("SUP-002", "Metro Cash & Carry Wholesale", "27AAACM9981K1Z4", "FMCG & Beverages", 1, "metrowholesale@paytm"),
        ("SUP-003", "Hindustan Kirana Supply Co.", "27AABCH7712M1Z9", "Packaged Foods", 1, "hindustansupply@paytm"),
    ]
    conn.executemany(
        "INSERT INTO suppliers (id, name, gstin, category, verified, upi_vpa) VALUES (?, ?, ?, ?, ?, ?)",
        suppliers,
    )

    # Seed one completed application for Sunita so Lender Dashboard & Repay Monitor have live history
    sunita_items = [
        {"name": "Basmati Rice (25kg x 10)", "qty": 10, "unit_price": 1800, "total": 18000, "priority": "essential", "margin_pct": 14},
        {"name": "Sunflower Oil (15L x 5)", "qty": 5, "unit_price": 2200, "total": 11000, "priority": "essential", "margin_pct": 12},
        {"name": "Festival Dry Fruit Packs", "qty": 20, "unit_price": 450, "total": 9000, "priority": "festival", "margin_pct": 22},
    ]
    sunita_opt = [
        {"name": "Basmati Rice (25kg x 10)", "qty": 10, "unit_price": 1800, "total": 18000, "priority": "essential", "margin_pct": 14, "kept": True},
        {"name": "Sunflower Oil (15L x 5)", "qty": 5, "unit_price": 2200, "total": 11000, "priority": "essential", "margin_pct": 12, "kept": True},
        {"name": "Festival Dry Fruit Packs", "qty": 12, "unit_price": 450, "total": 5400, "priority": "festival", "margin_pct": 22, "kept": True, "adjusted_from": 20},
    ]
    kfs = {
        "lender_name": "Paytm Partner NBFC (FinBridge Capital Ltd.)",
        "sanctioned_amount": 19400,
        "tenure_days": 30,
        "interest_rate_annual_pct": 18.0,
        "processing_fee": 194,
        "total_interest": 287,
        "total_repayable": 19881,
        "daily_qr_deduction": 663,
        "apr_pct": 21.4,
    }
    conn.execute(
        """
        INSERT INTO credit_applications (
            id, merchant_id, supplier_id, invoice_number, original_total, own_funds,
            requested_loan, safe_loan_limit, optimised_total, optimised_loan, savings_amount,
            status, items_json, optimised_items_json, anomalies_json, explanation_json, kfs_json,
            lender_notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "APP-2026-0901",
            "M-SUNITA-002",
            "SUP-001",
            "INV-GA-8841",
            38000.0,
            15000.0,
            23000.0,
            20000.0,
            34400.0,
            19400.0,
            3600.0,
            "DISBURSED",
            json.dumps(sunita_items),
            json.dumps(sunita_opt),
            json.dumps([]),
            json.dumps([
                "Conservative 60-day QR cash flow supports ₹20,000 safe borrowing.",
                "Essential staples (Rice, Oil) kept at 100%; Festival packs trimmed from 20 to 12 units.",
                "Borrowing reduced by ₹3,600 (15.7% less debt)."
            ]),
            json.dumps(kfs),
            "Approved under Kirana Festival Working Capital Policy. Direct supplier payout executed.",
            (now - timedelta(days=5)).isoformat(),
            (now - timedelta(days=4)).isoformat(),
        ),
    )

    conn.execute(
        """
        INSERT INTO payouts (id, application_id, supplier_id, amount, utr_reference, status, disbursed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "PAY-77410",
            "APP-2026-0901",
            "SUP-001",
            19400.0,
            "UTR20261212PTM99812",
            "SETTLED_TO_SUPPLIER",
            (now - timedelta(days=4)).isoformat(),
        ),
    )

    repay_rows = []
    for day_idx in range(1, 31):
        d = (now - timedelta(days=4) + timedelta(days=day_idx)).strftime("%Y-%m-%d")
        paid = 663.0 if day_idx <= 4 else 0.0
        st = "PAID" if day_idx <= 4 else "SCHEDULED"
        due = 663.0 if day_idx < 30 else kfs["total_repayable"] - 663.0 * 29
        repay_rows.append(("APP-2026-0901", d, due, paid, "PAYTM_QR_AUTO_DEDUCT", st))
    conn.executemany(
        "INSERT INTO repayments (application_id, due_date, amount_due, amount_paid, channel, status) VALUES (?, ?, ?, ?, ?, ?)",
        repay_rows,
    )

    conn.commit()
    conn.close()
