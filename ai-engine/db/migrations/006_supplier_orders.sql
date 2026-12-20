CREATE TABLE supplier_orders(merchant_id TEXT NOT NULL,order_id TEXT NOT NULL,consent_version TEXT NOT NULL,
  source_version BIGINT NOT NULL, business_date TEXT NOT NULL,status TEXT NOT NULL,supplier_id TEXT,lines_json TEXT NOT NULL,
  PRIMARY KEY(merchant_id,order_id));
CREATE INDEX supplier_orders_recent ON supplier_orders(merchant_id,consent_version,business_date);

