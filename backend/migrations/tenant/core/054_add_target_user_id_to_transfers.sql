-- TENANT CORE MIGRATION: 054
-- Domain: Add target_user_id to call_transfers to track the recipient employee UUID
-- Context: Every dedicated tenant database

ALTER TABLE call_transfers ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_call_transfers_target_user ON call_transfers (target_user_id);

INSERT INTO schema_migrations (migration_name) VALUES ('054_add_target_user_id_to_transfers')
    ON CONFLICT (migration_name) DO NOTHING;

