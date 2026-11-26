BEGIN;

CREATE SEQUENCE IF NOT EXISTS healthcare_appointment_code_seq;

ALTER TABLE healthcare_appointments
  ADD COLUMN IF NOT EXISTS appointment_code VARCHAR(24),
  ADD COLUMN IF NOT EXISTS appointment_type VARCHAR(24) NOT NULL DEFAULT 'new_patient',
  ADD COLUMN IF NOT EXISTS priority VARCHAR(12) NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS remarks TEXT;

UPDATE healthcare_appointments
   SET appointment_code = 'APT-' || LPAD(nextval('healthcare_appointment_code_seq')::text, 6, '0')
 WHERE appointment_code IS NULL;

ALTER TABLE healthcare_appointments
  ALTER COLUMN appointment_code SET DEFAULT ('APT-' || LPAD(nextval('healthcare_appointment_code_seq')::text, 6, '0')),
  ALTER COLUMN appointment_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_healthcare_appointments_code
  ON healthcare_appointments(appointment_code);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'healthcare_appointments_type_check') THEN
    ALTER TABLE healthcare_appointments ADD CONSTRAINT healthcare_appointments_type_check
      CHECK (appointment_type IN ('new_patient','returning_patient','regular_patient','emergency_patient','vip_patient'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'healthcare_appointments_priority_check') THEN
    ALTER TABLE healthcare_appointments ADD CONSTRAINT healthcare_appointments_priority_check
      CHECK (priority IN ('normal','emergency'));
  END IF;
END $$;

COMMIT;
