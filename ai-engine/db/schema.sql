-- Paytm StockBridge AI — PostgreSQL-compatible / SQLite Schema

CREATE TABLE IF NOT EXISTS merchants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    category TEXT NOT NULL,
    city TEXT NOT NULL,
    phone TEXT NOT NULL,
    preferred_language TEXT NOT NULL DEFAULT 'hi',
    cash_in_hand REAL NOT NULL DEFAULT 0,
    monthly_rent REAL NOT NULL DEFAULT 0,
    monthly_utilities REAL NOT NULL DEFAULT 0,
    existing_emi REAL NOT NULL DEFAULT 0,
    kyc_status TEXT NOT NULL DEFAULT 'VERIFIED',
    credit_score INTEGER NOT NULL DEFAULT 710,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS qr_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    merchant_id TEXT NOT NULL,
    tx_date TEXT NOT NULL,
    inflow_amount REAL NOT NULL,
    tx_count INTEGER NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(id)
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
    merchant_id TEXT NOT NULL,
    scope TEXT NOT NULL,
    granted INTEGER NOT NULL,
    granted_at TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(id)
);

CREATE TABLE IF NOT EXISTS credit_applications (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    supplier_id TEXT,
    invoice_number TEXT NOT NULL,
    original_total REAL NOT NULL,
    own_funds REAL NOT NULL,
    requested_loan REAL NOT NULL,
    safe_loan_limit REAL NOT NULL,
    optimised_total REAL NOT NULL,
    optimised_loan REAL NOT NULL,
    savings_amount REAL NOT NULL,
    status TEXT NOT NULL,
    items_json TEXT NOT NULL,
    optimised_items_json TEXT NOT NULL,
    anomalies_json TEXT NOT NULL,
    explanation_json TEXT NOT NULL,
    kfs_json TEXT,
    lender_notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(id)
);

CREATE TABLE IF NOT EXISTS payouts (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    supplier_id TEXT NOT NULL,
    amount REAL NOT NULL,
    utr_reference TEXT NOT NULL,
    status TEXT NOT NULL,
    disbursed_at TEXT NOT NULL,
    FOREIGN KEY (application_id) REFERENCES credit_applications(id)
);

CREATE TABLE IF NOT EXISTS repayments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id TEXT NOT NULL,
    due_date TEXT NOT NULL,
    amount_due REAL NOT NULL,
    amount_paid REAL NOT NULL DEFAULT 0,
    channel TEXT NOT NULL DEFAULT 'PAYTM_QR_AUTO_DEDUCT',
    status TEXT NOT NULL DEFAULT 'SCHEDULED',
    FOREIGN KEY (application_id) REFERENCES credit_applications(id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    supplier_id TEXT NOT NULL,
    item_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    unit_price REAL NOT NULL,
    priority TEXT NOT NULL,
    margin_pct REAL NOT NULL,
    festival_tag TEXT,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);

CREATE TABLE IF NOT EXISTS reminders (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    festival TEXT NOT NULL,
    stage TEXT NOT NULL,
    due_date TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(id)
);
