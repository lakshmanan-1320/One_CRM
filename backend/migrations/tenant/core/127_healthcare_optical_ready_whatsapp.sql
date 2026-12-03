BEGIN;

CREATE TABLE IF NOT EXISTS healthcare_optical_order_notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id UUID NOT NULL UNIQUE REFERENCES healthcare_ophthalmology_records(record_id) ON DELETE CASCADE,
  status VARCHAR(16) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','sent','failed','cancelled')),
  attempts SMALLINT NOT NULL DEFAULT 0,
  locked_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  provider_message_id TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hc_optical_ready_wa_due
  ON healthcare_optical_order_notifications(status,created_at)
  WHERE status IN ('queued','processing');

COMMIT;
