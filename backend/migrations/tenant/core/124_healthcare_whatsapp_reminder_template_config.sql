BEGIN;

ALTER TABLE healthcare_surgery_review_notifications
  DROP CONSTRAINT IF EXISTS healthcare_surgery_review_notifications_notification_type_check;
ALTER TABLE healthcare_surgery_review_notifications
  ADD CONSTRAINT healthcare_surgery_review_notifications_notification_type_check
  CHECK (notification_type ~ '^review_[1-9][0-9]{0,2}h$');

CREATE TABLE IF NOT EXISTS healthcare_whatsapp_reminder_configs (
  event_key VARCHAR(80) PRIMARY KEY,
  template_name VARCHAR(512) NOT NULL,
  template_language VARCHAR(32) NOT NULL,
  variable_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  reminder_hours INTEGER[] NOT NULL DEFAULT ARRAY[24,2],
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT healthcare_whatsapp_reminder_hours_check CHECK (cardinality(reminder_hours) BETWEEN 1 AND 5 AND 0 < ALL(reminder_hours) AND 720 >= ALL(reminder_hours))
);

COMMIT;
