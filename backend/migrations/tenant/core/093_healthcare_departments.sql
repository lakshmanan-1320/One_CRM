BEGIN;

CREATE SEQUENCE IF NOT EXISTS healthcare_department_code_seq;

CREATE TABLE IF NOT EXISTS healthcare_departments (
  department_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_code VARCHAR(24) NOT NULL UNIQUE DEFAULT
    ('DEPT-' || LPAD(nextval('healthcare_department_code_seq')::text, 6, '0')),
  department_name VARCHAR(180) NOT NULL,
  department_head VARCHAR(180),
  description TEXT,
  contact_number VARCHAR(30),
  email VARCHAR(254),
  status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_healthcare_departments_name
  ON healthcare_departments (LOWER(department_name));
CREATE INDEX IF NOT EXISTS idx_healthcare_departments_status
  ON healthcare_departments (status);

COMMIT;
