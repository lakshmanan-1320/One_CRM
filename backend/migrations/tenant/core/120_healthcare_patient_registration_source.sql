BEGIN;

ALTER TABLE healthcare_patients
  ADD COLUMN IF NOT EXISTS registration_source VARCHAR(20);

UPDATE healthcare_patients
   SET registration_source = CASE
     WHEN linked_record_type IN ('lead', 'contact') THEN linked_record_type
     ELSE 'walk_in'
   END
 WHERE registration_source IS NULL;

ALTER TABLE healthcare_patients
  ALTER COLUMN registration_source SET DEFAULT 'walk_in',
  ALTER COLUMN registration_source SET NOT NULL;

ALTER TABLE healthcare_patients
  ADD CONSTRAINT healthcare_patients_registration_source_check
  CHECK (registration_source IN ('walk_in', 'lead', 'contact'));

COMMIT;
