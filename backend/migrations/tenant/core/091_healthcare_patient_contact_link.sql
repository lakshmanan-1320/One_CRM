BEGIN;

ALTER TABLE healthcare_patients
  ADD COLUMN IF NOT EXISTS linked_record_type VARCHAR(10)
    CHECK (linked_record_type IS NULL OR linked_record_type IN ('contact','lead')),
  ADD COLUMN IF NOT EXISTS linked_record_id UUID,
  ADD COLUMN IF NOT EXISTS linked_record_name VARCHAR(240);

CREATE INDEX IF NOT EXISTS idx_healthcare_patients_linked_record
  ON healthcare_patients (linked_record_type, linked_record_id);

COMMIT;
