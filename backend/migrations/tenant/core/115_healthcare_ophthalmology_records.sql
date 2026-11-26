BEGIN;

CREATE TABLE IF NOT EXISTS healthcare_ophthalmology_records (
  record_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_code VARCHAR(100) NOT NULL,
  patient_id UUID NOT NULL REFERENCES healthcare_patients(patient_id) ON DELETE RESTRICT,
  doctor_id UUID REFERENCES healthcare_doctors(doctor_id) ON DELETE SET NULL,
  record_date DATE NOT NULL DEFAULT CURRENT_DATE,
  title VARCHAR(240) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hc_ophthalmology_records_feature_date
  ON healthcare_ophthalmology_records(feature_code, record_date DESC)
  WHERE status <> 'archived';
CREATE INDEX IF NOT EXISTS idx_hc_ophthalmology_records_patient
  ON healthcare_ophthalmology_records(patient_id, record_date DESC);
CREATE INDEX IF NOT EXISTS idx_hc_ophthalmology_records_status
  ON healthcare_ophthalmology_records(feature_code, status);
CREATE INDEX IF NOT EXISTS idx_hc_ophthalmology_records_active
  ON healthcare_ophthalmology_records(feature_code, is_active, record_date DESC);

COMMIT;
