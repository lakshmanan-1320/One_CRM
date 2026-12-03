BEGIN;

ALTER TABLE healthcare_appointment_whatsapp_notifications
  DROP CONSTRAINT IF EXISTS healthcare_appointment_whatsapp_notifications_notification_type_check;
ALTER TABLE healthcare_appointment_whatsapp_notifications
  ADD CONSTRAINT healthcare_appointment_whatsapp_notifications_notification_type_check
  CHECK (notification_type='confirmation' OR notification_type ~ '^reminder_[1-9][0-9]{0,2}h$');

COMMIT;
