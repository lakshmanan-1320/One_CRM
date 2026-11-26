BEGIN;

ALTER TABLE healthcare_patients
  ALTER COLUMN date_of_birth DROP NOT NULL;

COMMIT;
