BEGIN;

ALTER TABLE healthcare_ophthalmology_records
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_hc_ophthalmology_records_active
  ON healthcare_ophthalmology_records(feature_code, is_active, record_date DESC);

COMMIT;
