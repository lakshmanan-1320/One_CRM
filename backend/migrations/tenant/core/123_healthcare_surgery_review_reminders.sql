BEGIN;

ALTER TABLE healthcare_ophthalmology_records
  ADD COLUMN IF NOT EXISTS whatsapp_consent_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS whatsapp_consent_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whatsapp_consent_confirmed_by UUID REFERENCES users(user_id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS healthcare_surgery_review_notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id UUID NOT NULL REFERENCES healthcare_ophthalmology_records(record_id) ON DELETE CASCADE,
  notification_type VARCHAR(16) NOT NULL CHECK (notification_type IN ('review_24h','review_2h')),
  scheduled_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','sent','failed','cancelled')),
  attempts SMALLINT NOT NULL DEFAULT 0,
  locked_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  provider_message_id TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (record_id, notification_type)
);

CREATE INDEX IF NOT EXISTS idx_hc_surgery_review_wa_due
  ON healthcare_surgery_review_notifications(status, scheduled_at)
  WHERE status IN ('queued','processing');

COMMIT;
