BEGIN;

CREATE SEQUENCE IF NOT EXISTS healthcare_feedback_complaint_code_seq;

CREATE TABLE IF NOT EXISTS healthcare_patient_feedback_complaints (
  record_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_code VARCHAR(24) NOT NULL UNIQUE DEFAULT ('HFC-' || LPAD(nextval('healthcare_feedback_complaint_code_seq')::text, 6, '0')),
  record_type VARCHAR(16) NOT NULL CHECK (record_type IN ('feedback','complaint')),
  patient_id UUID NOT NULL REFERENCES healthcare_patients(patient_id) ON DELETE RESTRICT,
  appointment_id UUID REFERENCES healthcare_appointments(appointment_id) ON DELETE SET NULL,
  department_id UUID REFERENCES healthcare_departments(department_id) ON DELETE SET NULL,
  doctor_id UUID REFERENCES healthcare_doctors(doctor_id) ON DELETE SET NULL,
  record_date DATE NOT NULL DEFAULT CURRENT_DATE,
  rating SMALLINT CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  feedback_type VARCHAR(16),
  feedback_category VARCHAR(80),
  consultation_satisfied SMALLINT CHECK (consultation_satisfied IS NULL OR consultation_satisfied BETWEEN 1 AND 5),
  waiting_acceptable BOOLEAN,
  staff_helpful BOOLEAN,
  hospital_clean BOOLEAN,
  recommend_hospital BOOLEAN,
  comments TEXT,
  complaint_category VARCHAR(80),
  complaint_description TEXT,
  priority VARCHAR(12) CHECK (priority IS NULL OR priority IN ('low','medium','high','critical')),
  assigned_to UUID REFERENCES users(user_id) ON DELETE SET NULL,
  due_date DATE,
  status VARCHAR(16) NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','in_progress','resolved','closed')),
  resolution_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (record_type <> 'feedback' OR (rating IS NOT NULL AND feedback_category IS NOT NULL)),
  CHECK (record_type <> 'complaint' OR (complaint_category IS NOT NULL AND complaint_description IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_healthcare_feedback_complaints_patient_date
  ON healthcare_patient_feedback_complaints(patient_id,record_date DESC);
CREATE INDEX IF NOT EXISTS idx_healthcare_feedback_complaints_type_status
  ON healthcare_patient_feedback_complaints(record_type,status,is_active);

COMMIT;
