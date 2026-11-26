BEGIN;

CREATE SEQUENCE IF NOT EXISTS healthcare_doctor_code_seq;

CREATE TABLE IF NOT EXISTS healthcare_doctors (
  doctor_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_code VARCHAR(24) NOT NULL UNIQUE DEFAULT
    ('DOC-' || LPAD(nextval('healthcare_doctor_code_seq')::text, 6, '0')),
  doctor_name VARCHAR(180) NOT NULL,
  specialty VARCHAR(180),
  phone VARCHAR(30),
  email VARCHAR(254),
  status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_healthcare_doctors_email
  ON healthcare_doctors (LOWER(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_healthcare_doctors_status
  ON healthcare_doctors (status);

ALTER TABLE healthcare_departments
  ADD COLUMN IF NOT EXISTS department_head_doctor_id UUID
    REFERENCES healthcare_doctors(doctor_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_healthcare_departments_head_doctor
  ON healthcare_departments (department_head_doctor_id);

COMMIT;
