BEGIN;

ALTER TABLE healthcare_surgery_review_notifications
  DROP CONSTRAINT IF EXISTS healthcare_surgery_review_notifications_notification_type_check;
ALTER TABLE healthcare_surgery_review_notifications
  ADD CONSTRAINT healthcare_surgery_review_notifications_notification_type_check
  CHECK (notification_type ~ '^review_[1-9][0-9]{0,2}h$');

COMMIT;
