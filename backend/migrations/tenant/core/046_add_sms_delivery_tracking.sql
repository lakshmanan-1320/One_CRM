-- TENANT CORE MIGRATION: 046
-- Domain: SMS delivery tracking on the shared omni-channel messages table
-- Context: Every dedicated tenant database

ALTER TABLE messages ADD COLUMN IF NOT EXISTS status              VARCHAR(30) NOT NULL DEFAULT 'sent';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS provider_key        VARCHAR(60);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS provider_request_id VARCHAR(120);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS template_id         UUID;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS error_message       TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS delivered_at        TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS status_updated_at   TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_messages_channel_lead
  ON messages (channel, lead_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_channel_sent
  ON messages (channel, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_provider_request
  ON messages (channel, provider_request_id);

INSERT INTO schema_migrations (migration_name) VALUES ('046_add_sms_delivery_tracking')
    ON CONFLICT (migration_name) DO NOTHING;
