CREATE TABLE business_requests(application_id TEXT PRIMARY KEY REFERENCES credit_applications(id), requested_paise BIGINT NOT NULL, requested_tenure INTEGER NOT NULL, evidence TEXT NOT NULL);
CREATE INDEX outbox_consent_versions ON outbox_events(merchant_id,topic,version);
ALTER TABLE payouts ADD COLUMN beneficiary_type TEXT NOT NULL DEFAULT 'supplier';

