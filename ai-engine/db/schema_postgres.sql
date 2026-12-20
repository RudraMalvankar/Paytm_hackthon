-- Paytm StockBridge AI — PostgreSQL (Neon / Cloud) Schema

CREATE TABLE IF NOT EXISTS merchants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    category TEXT NOT NULL,
    city TEXT NOT NULL,
    phone TEXT NOT NULL,
    preferred_language TEXT NOT NULL DEFAULT 'hi',
    cash_in_hand DOUBLE PRECISION NOT NULL DEFAULT 0,
    monthly_rent DOUBLE PRECISION NOT NULL DEFAULT 0,
    monthly_utilities DOUBLE PRECISION NOT NULL DEFAULT 0,
    existing_emi DOUBLE PRECISION NOT NULL DEFAULT 0,
    kyc_status TEXT NOT NULL DEFAULT 'VERIFIED',
    credit_score INTEGER NOT NULL DEFAULT 710,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS qr_transactions (
    id SERIAL PRIMARY KEY,
    merchant_id TEXT NOT NULL REFERENCES merchants(id),
    tx_date TEXT NOT NULL,
    inflow_amount DOUBLE PRECISION NOT NULL,
    tx_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    gstin TEXT NOT NULL,
    category TEXT NOT NULL,
    verified INTEGER NOT NULL DEFAULT 1,
    upi_vpa TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consent_records (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL REFERENCES merchants(id),
    scope TEXT NOT NULL,
    granted INTEGER NOT NULL,
    granted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_applications (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL REFERENCES merchants(id),
    supplier_id TEXT,
    invoice_number TEXT NOT NULL,
    original_total DOUBLE PRECISION NOT NULL,
    own_funds DOUBLE PRECISION NOT NULL,
    requested_loan DOUBLE PRECISION NOT NULL,
    safe_loan_limit DOUBLE PRECISION NOT NULL,
    optimised_total DOUBLE PRECISION NOT NULL,
    optimised_loan DOUBLE PRECISION NOT NULL,
    savings_amount DOUBLE PRECISION NOT NULL,
    status TEXT NOT NULL,
    items_json TEXT NOT NULL,
    optimised_items_json TEXT NOT NULL,
    anomalies_json TEXT NOT NULL,
    explanation_json TEXT NOT NULL,
    kfs_json TEXT,
    lender_notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payouts (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES credit_applications(id),
    supplier_id TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    utr_reference TEXT NOT NULL,
    status TEXT NOT NULL,
    disbursed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repayments (
    id SERIAL PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES credit_applications(id),
    due_date TEXT NOT NULL,
    amount_due DOUBLE PRECISION NOT NULL,
    amount_paid DOUBLE PRECISION NOT NULL DEFAULT 0,
    channel TEXT NOT NULL DEFAULT 'PAYTM_QR_AUTO_DEDUCT',
    status TEXT NOT NULL DEFAULT 'SCHEDULED'
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    actor_role TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details_json TEXT NOT NULL,
    prev_hash TEXT NOT NULL DEFAULT 'GENESIS',
    entry_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    key TEXT PRIMARY KEY,
    endpoint TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_snapshots (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    consent_id TEXT NOT NULL,
    policy_version TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    request_json TEXT NOT NULL,
    result_json TEXT NOT NULL,
    context_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS repayment_events (
    event_id TEXT PRIMARY KEY,
    repayment_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_catalog (
    id TEXT PRIMARY KEY,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id),
    item_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    unit_price DOUBLE PRECISION NOT NULL,
    priority TEXT NOT NULL,
    margin_pct DOUBLE PRECISION NOT NULL,
    festival_tag TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL REFERENCES merchants(id),
    festival TEXT NOT NULL,
    stage TEXT NOT NULL,
    due_date TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL
);
