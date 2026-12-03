BEGIN;

ALTER TABLE healthcare_appointments
  ADD COLUMN IF NOT EXISTS appointment_whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS appointment_whatsapp_opt_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS appointment_whatsapp_opt_in_by UUID REFERENCES users(user_id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS healthcare_appointment_whatsapp_notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES healthcare_appointments(appointment_id) ON DELETE CASCADE,
  notification_type VARCHAR(24) NOT NULL CHECK (notification_type IN ('confirmation','reminder_24h','reminder_2h')),
  scheduled_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','sent','failed','cancelled')),
  attempts SMALLINT NOT NULL DEFAULT 0,
  locked_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  provider_message_id TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (appointment_id, notification_type)
);

CREATE INDEX IF NOT EXISTS idx_healthcare_appt_wa_due
  ON healthcare_appointment_whatsapp_notifications(status, scheduled_at)
  WHERE status IN ('queued','processing');

COMMIT;
