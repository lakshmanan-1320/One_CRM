BEGIN;

-- Generic specialty event feed. Specialty modules can write one row per
-- source record; the patient view does not need specialty-specific UI code.
CREATE TABLE IF NOT EXISTS healthcare_patient_timeline_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES healthcare_patients(patient_id) ON DELETE CASCADE,
  specialty_key VARCHAR(80) NOT NULL,
  module_code VARCHAR(100) NOT NULL,
  menu_key VARCHAR(100) NOT NULL DEFAULT 'healthcare_crm',
  submenu_key VARCHAR(100) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  title VARCHAR(240) NOT NULL,
  summary TEXT,
  status VARCHAR(40),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source_type VARCHAR(100) NOT NULL,
  source_id VARCHAR(160) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_hc_patient_timeline_patient_date
  ON healthcare_patient_timeline_events(patient_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_hc_patient_timeline_specialty
  ON healthcare_patient_timeline_events(patient_id, specialty_key, occurred_at DESC);

COMMIT;
