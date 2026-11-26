BEGIN;

CREATE SEQUENCE IF NOT EXISTS healthcare_patient_code_seq;

CREATE TABLE IF NOT EXISTS healthcare_patients (
  patient_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_code VARCHAR(24) NOT NULL UNIQUE DEFAULT
    ('PAT-' || LPAD(nextval('healthcare_patient_code_seq')::text, 6, '0')),
  patient_name VARCHAR(200) NOT NULL,
  date_of_birth DATE NOT NULL,
  age SMALLINT CHECK (age IS NULL OR age BETWEEN 0 AND 150),
  gender VARCHAR(20) NOT NULL CHECK (gender IN ('Male','Female','Other')),
  mobile_number VARCHAR(30) NOT NULL,
  alternate_number VARCHAR(30),
  email VARCHAR(254),
  blood_group VARCHAR(5),
  address TEXT,
  city VARCHAR(120),
  state VARCHAR(120),
  emergency_contact VARCHAR(120),
  registration_date DATE NOT NULL DEFAULT CURRENT_DATE,
  aadhaar_number VARCHAR(12),
  patient_type VARCHAR(20) NOT NULL DEFAULT 'New' CHECK (patient_type IN ('New','Existing')),
  patient_photo TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_healthcare_patients_name ON healthcare_patients (LOWER(patient_name));
CREATE INDEX IF NOT EXISTS idx_healthcare_patients_mobile ON healthcare_patients (mobile_number);
CREATE INDEX IF NOT EXISTS idx_healthcare_patients_active ON healthcare_patients (is_active);

COMMIT;
