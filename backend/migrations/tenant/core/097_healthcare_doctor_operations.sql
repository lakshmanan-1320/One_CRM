BEGIN;

ALTER TABLE healthcare_doctors
  ADD COLUMN IF NOT EXISTS gender VARCHAR(20),
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS profile_photo TEXT,
  ADD COLUMN IF NOT EXISTS qualification TEXT,
  ADD COLUMN IF NOT EXISTS certifications JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS experience_years SMALLINT CHECK (experience_years IS NULL OR experience_years BETWEEN 0 AND 80),
  ADD COLUMN IF NOT EXISTS registration_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS consultation_fee NUMERIC(12,2) CHECK (consultation_fee IS NULL OR consultation_fee >= 0),
  ADD COLUMN IF NOT EXISTS employment_type VARCHAR(20) CHECK (employment_type IS NULL OR employment_type IN ('full_time','part_time','visiting')),
  ADD COLUMN IF NOT EXISTS joining_date DATE;

CREATE TABLE IF NOT EXISTS healthcare_doctor_departments (
  doctor_id UUID NOT NULL REFERENCES healthcare_doctors(doctor_id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES healthcare_departments(department_id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (doctor_id,department_id)
);

CREATE TABLE IF NOT EXISTS healthcare_doctor_roster (
  roster_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES healthcare_doctors(doctor_id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME,
  end_time TIME,
  slot_duration SMALLINT NOT NULL DEFAULT 30 CHECK (slot_duration IN (15,20,30)),
  daily_capacity SMALLINT CHECK (daily_capacity IS NULL OR daily_capacity > 0),
  is_working_day BOOLEAN NOT NULL DEFAULT TRUE,
  emergency_available BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (NOT is_working_day OR (start_time IS NOT NULL AND end_time > start_time)),
  UNIQUE (doctor_id,day_of_week)
);

CREATE TABLE IF NOT EXISTS healthcare_doctor_availability (
  availability_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES healthcare_doctors(doctor_id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  availability_type VARCHAR(20) NOT NULL CHECK (availability_type IN ('unavailable','temporary','emergency')),
  reason TEXT,
  capacity SMALLINT CHECK (capacity IS NULL OR capacity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS healthcare_appointments (
  appointment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES healthcare_patients(patient_id) ON DELETE SET NULL,
  doctor_id UUID NOT NULL REFERENCES healthcare_doctors(doctor_id) ON DELETE RESTRICT,
  department_id UUID REFERENCES healthcare_departments(department_id) ON DELETE SET NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  status VARCHAR(24) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','completed','cancelled','no_show','reschedule_required')),
  visit_type VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (visit_type IN ('new','follow_up')),
  consultation_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (consultation_fee >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS healthcare_doctor_leaves (
  leave_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES healthcare_doctors(doctor_id) ON DELETE CASCADE,
  leave_type VARCHAR(40) NOT NULL,
  from_date DATE NOT NULL,
  to_date DATE NOT NULL,
  reason TEXT NOT NULL,
  approval_status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending','approved','rejected')),
  substitute_doctor_id UUID REFERENCES healthcare_doctors(doctor_id) ON DELETE SET NULL,
  affected_appointments INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (to_date >= from_date)
);

CREATE INDEX IF NOT EXISTS idx_healthcare_doctor_roster_doctor ON healthcare_doctor_roster(doctor_id,day_of_week);
CREATE INDEX IF NOT EXISTS idx_healthcare_doctor_availability_period ON healthcare_doctor_availability(doctor_id,starts_at,ends_at);
CREATE INDEX IF NOT EXISTS idx_healthcare_appointments_doctor_date ON healthcare_appointments(doctor_id,starts_at,status);
CREATE INDEX IF NOT EXISTS idx_healthcare_appointments_patient ON healthcare_appointments(patient_id,starts_at DESC);
CREATE INDEX IF NOT EXISTS idx_healthcare_doctor_leaves_doctor_date ON healthcare_doctor_leaves(doctor_id,from_date,to_date,approval_status);

COMMIT;
