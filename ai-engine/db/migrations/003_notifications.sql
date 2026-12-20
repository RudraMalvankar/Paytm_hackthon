CREATE TABLE merchant_preferences(merchant_id TEXT PRIMARY KEY, notifications_enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE scheduled_signals(merchant_id TEXT NOT NULL, consent_version TEXT NOT NULL, reason TEXT NOT NULL, due_at TEXT NOT NULL,expires_at TEXT NOT NULL,PRIMARY KEY(merchant_id,reason));
CREATE INDEX signals_due ON scheduled_signals(due_at);
ALTER TABLE credit_opportunities ADD COLUMN snoozed_until TEXT;
CREATE INDEX opportunity_snoozes ON credit_opportunities(status,snoozed_until);

