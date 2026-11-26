BEGIN;

ALTER TABLE healthcare_appointments
  ALTER COLUMN consultation_fee TYPE NUMERIC(12,2)
  USING consultation_fee::numeric(12,2);

COMMIT;
