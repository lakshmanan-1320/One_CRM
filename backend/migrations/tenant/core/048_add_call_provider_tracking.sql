-- TENANT CORE MIGRATION: 048
-- Domain: Phone-provider calls (TCN) on the existing activity `calls` table,
--         so they appear on Activities -> Calls next to manually logged calls.
-- Context: Every dedicated tenant database

ALTER TABLE calls ADD COLUMN IF NOT EXISTS provider          VARCHAR(40);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS provider_call_sid VARCHAR(60);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS call_line_id      UUID;
-- initiated | answered | completed | no_answer | failed | canceled
ALTER TABLE calls ADD COLUMN IF NOT EXISTS call_status       VARCHAR(30);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS answered_at       TIMESTAMPTZ;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS end_reason        TEXT;

CREATE INDEX IF NOT EXISTS idx_calls_provider_sid ON calls (provider, provider_call_sid);
CREATE INDEX IF NOT EXISTS idx_calls_lead_started ON calls (lead_id, started_at DESC);

INSERT INTO schema_migrations (migration_name) VALUES ('048_add_call_provider_tracking')
    ON CONFLICT (migration_name) DO NOTHING;
