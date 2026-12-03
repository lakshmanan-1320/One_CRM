BEGIN;

-- Referral & Eye Camp Tracking.
-- Engagement data only: no examination findings, diagnoses or prescriptions.
-- Camp attendees record only "hospital visit advised" and a service category.

CREATE SEQUENCE IF NOT EXISTS healthcare_referrer_code_seq;
CREATE SEQUENCE IF NOT EXISTS healthcare_referral_code_seq;
CREATE SEQUENCE IF NOT EXISTS healthcare_eye_camp_code_seq;
CREATE SEQUENCE IF NOT EXISTS healthcare_camp_registration_code_seq;

-- 1. People and organisations that send patients to the hospital.
CREATE TABLE IF NOT EXISTS healthcare_referrers (
  referrer_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_code               VARCHAR(24) NOT NULL UNIQUE DEFAULT
                                ('RFR-' || LPAD(nextval('healthcare_referrer_code_seq')::text, 6, '0')),
  referrer_name               VARCHAR(200) NOT NULL,
  referrer_type               VARCHAR(30) NOT NULL CHECK (referrer_type IN
                                ('optometrist','general_physician','ophthalmologist','optical_store','hospital','ngo','other')),
  organisation_name           VARCHAR(200),
  mobile_number               VARCHAR(30),
  email                       VARCHAR(254),
  city                        VARCHAR(120),
  area                        VARCHAR(160),
  registration_number         VARCHAR(100),
  relationship_owner_user_id  UUID REFERENCES users(user_id) ON DELETE SET NULL,
  referrer_status             VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (referrer_status IN ('active','inactive')),
  notes                       TEXT,
  created_by                  UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hc_referrers_name ON healthcare_referrers (LOWER(referrer_name));
CREATE INDEX IF NOT EXISTS idx_hc_referrers_mobile ON healthcare_referrers (mobile_number);
CREATE INDEX IF NOT EXISTS idx_hc_referrers_status_type ON healthcare_referrers (referrer_status, referrer_type);
CREATE INDEX IF NOT EXISTS idx_hc_referrers_owner ON healthcare_referrers (relationship_owner_user_id);

-- 2. Eye camps (screening outreach events).
CREATE TABLE IF NOT EXISTS healthcare_eye_camps (
  eye_camp_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  eye_camp_code             VARCHAR(24) NOT NULL UNIQUE DEFAULT
                              ('CAMP-' || LPAD(nextval('healthcare_eye_camp_code_seq')::text, 6, '0')),
  camp_name                 VARCHAR(200) NOT NULL,
  camp_type                 VARCHAR(30) NOT NULL CHECK (camp_type IN
                              ('general_screening','cataract_screening','diabetic_eye_screening',
                               'school_screening','corporate_screening','community_outreach')),
  partner_referrer_id       UUID REFERENCES healthcare_referrers(referrer_id) ON DELETE SET NULL,
  partner_organisation_name VARCHAR(200),
  venue_name                VARCHAR(200) NOT NULL,
  venue_address             TEXT,
  city                      VARCHAR(120),
  camp_date                 DATE NOT NULL,
  start_time                TIME,
  end_time                  TIME,
  coordinator_user_id       UUID REFERENCES users(user_id) ON DELETE SET NULL,
  target_registrations      INTEGER CHECK (target_registrations IS NULL OR target_registrations > 0),
  camp_cost                 NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (camp_cost >= 0),
  camp_status               VARCHAR(12) NOT NULL DEFAULT 'planned'
                              CHECK (camp_status IN ('planned','ongoing','completed','cancelled')),
  cancellation_reason       TEXT,
  notes                     TEXT,
  reminder_sent_at          TIMESTAMPTZ,
  created_by                UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (start_time IS NULL OR end_time IS NULL OR end_time > start_time),
  CHECK (camp_status <> 'cancelled' OR cancellation_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_hc_eye_camps_date_status ON healthcare_eye_camps (camp_date DESC, camp_status);
CREATE INDEX IF NOT EXISTS idx_hc_eye_camps_coordinator ON healthcare_eye_camps (coordinator_user_id);
CREATE INDEX IF NOT EXISTS idx_hc_eye_camps_partner ON healthcare_eye_camps (partner_referrer_id);

-- 3. Staff and doctors assigned to a camp.
CREATE TABLE IF NOT EXISTS healthcare_eye_camp_staff (
  eye_camp_staff_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  eye_camp_id        UUID NOT NULL REFERENCES healthcare_eye_camps(eye_camp_id) ON DELETE CASCADE,
  user_id            UUID REFERENCES users(user_id) ON DELETE CASCADE,
  doctor_id          UUID REFERENCES healthcare_doctors(doctor_id) ON DELETE CASCADE,
  staff_role         VARCHAR(20) NOT NULL DEFAULT 'volunteer'
                       CHECK (staff_role IN ('coordinator','doctor','optometrist','counsellor','volunteer','other')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (user_id IS NOT NULL OR doctor_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hc_eye_camp_staff_user
  ON healthcare_eye_camp_staff (eye_camp_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_hc_eye_camp_staff_doctor
  ON healthcare_eye_camp_staff (eye_camp_id, doctor_id) WHERE doctor_id IS NOT NULL AND user_id IS NULL;

-- 4. One pipeline for every referred patient, whether sent by a referrer or
--    advised at an eye camp.
CREATE TABLE IF NOT EXISTS healthcare_referrals (
  referral_id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_code                 VARCHAR(24) NOT NULL UNIQUE DEFAULT
                                  ('RFL-' || LPAD(nextval('healthcare_referral_code_seq')::text, 6, '0')),
  referral_source               VARCHAR(12) NOT NULL CHECK (referral_source IN ('referrer','eye_camp')),
  referrer_id                   UUID REFERENCES healthcare_referrers(referrer_id) ON DELETE RESTRICT,
  eye_camp_id                   UUID REFERENCES healthcare_eye_camps(eye_camp_id) ON DELETE RESTRICT,
  camp_registration_id          UUID,
  patient_name                  VARCHAR(200) NOT NULL,
  mobile_number                 VARCHAR(30) NOT NULL,
  age                           SMALLINT CHECK (age IS NULL OR age BETWEEN 0 AND 150),
  gender                        VARCHAR(20) CHECK (gender IS NULL OR gender IN ('Male','Female','Other')),
  service_category              VARCHAR(30) NOT NULL CHECK (service_category IN
                                  ('cataract','refractive_lasik','retina','glaucoma','cornea',
                                   'paediatric','oculoplasty','optical','general_eye_care')),
  referral_priority             VARCHAR(10) NOT NULL DEFAULT 'routine' CHECK (referral_priority IN ('routine','urgent')),
  referral_date                 DATE NOT NULL DEFAULT CURRENT_DATE,
  referral_notes                TEXT,
  lead_id                       UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
  patient_id                    UUID REFERENCES healthcare_patients(patient_id) ON DELETE SET NULL,
  appointment_id                UUID REFERENCES healthcare_appointments(appointment_id) ON DELETE SET NULL,
  referral_status               VARCHAR(20) NOT NULL DEFAULT 'received' CHECK (referral_status IN
                                  ('received','contacted','appointment_booked','visited',
                                   'surgery_advised','surgery_done','closed')),
  closed_reason                 VARCHAR(30) CHECK (closed_reason IS NULL OR closed_reason IN
                                  ('not_interested','unreachable','treated_elsewhere','not_eligible','duplicate','other')),
  closed_remarks                TEXT,
  contacted_at                  TIMESTAMPTZ,
  appointment_booked_at         TIMESTAMPTZ,
  visited_at                    TIMESTAMPTZ,
  surgery_advised_at            TIMESTAMPTZ,
  surgery_done_at               TIMESTAMPTZ,
  closed_at                     TIMESTAMPTZ,
  assigned_to_user_id           UUID REFERENCES users(user_id) ON DELETE SET NULL,
  outcome_shared_with_referrer  BOOLEAN NOT NULL DEFAULT FALSE,
  outcome_shared_at             TIMESTAMPTZ,
  overdue_alerted_at            TIMESTAMPTZ,
  is_active                     BOOLEAN NOT NULL DEFAULT TRUE,
  created_by                    UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (referral_source <> 'referrer' OR referrer_id IS NOT NULL),
  CHECK (referral_source <> 'eye_camp' OR eye_camp_id IS NOT NULL),
  CHECK (referral_status <> 'closed' OR closed_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_hc_referrals_status_date ON healthcare_referrals (referral_status, referral_date DESC) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_hc_referrals_referrer ON healthcare_referrals (referrer_id, referral_date DESC);
CREATE INDEX IF NOT EXISTS idx_hc_referrals_eye_camp ON healthcare_referrals (eye_camp_id);
CREATE INDEX IF NOT EXISTS idx_hc_referrals_patient ON healthcare_referrals (patient_id);
CREATE INDEX IF NOT EXISTS idx_hc_referrals_mobile ON healthcare_referrals (mobile_number);
CREATE INDEX IF NOT EXISTS idx_hc_referrals_assignee ON healthcare_referrals (assigned_to_user_id, referral_status);

-- 5. Attendees registered at an eye camp.
CREATE TABLE IF NOT EXISTS healthcare_eye_camp_registrations (
  camp_registration_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camp_registration_code    VARCHAR(24) NOT NULL UNIQUE DEFAULT
                              ('CREG-' || LPAD(nextval('healthcare_camp_registration_code_seq')::text, 6, '0')),
  eye_camp_id               UUID NOT NULL REFERENCES healthcare_eye_camps(eye_camp_id) ON DELETE RESTRICT,
  attendee_name             VARCHAR(200) NOT NULL,
  age                       SMALLINT CHECK (age IS NULL OR age BETWEEN 0 AND 150),
  gender                    VARCHAR(20) CHECK (gender IS NULL OR gender IN ('Male','Female','Other')),
  mobile_number             VARCHAR(30),
  area                      VARCHAR(160),
  guardian_name             VARCHAR(200),
  guardian_mobile_number    VARCHAR(30),
  contact_consent           BOOLEAN NOT NULL DEFAULT FALSE,
  contact_consent_at        TIMESTAMPTZ,
  screening_completed       BOOLEAN NOT NULL DEFAULT FALSE,
  hospital_visit_advised    BOOLEAN NOT NULL DEFAULT FALSE,
  advised_service_category  VARCHAR(30) CHECK (advised_service_category IS NULL OR advised_service_category IN
                              ('cataract','refractive_lasik','retina','glaucoma','cornea',
                               'paediatric','oculoplasty','optical','general_eye_care')),
  advice_priority           VARCHAR(10) NOT NULL DEFAULT 'routine' CHECK (advice_priority IN ('routine','urgent')),
  referral_id               UUID REFERENCES healthcare_referrals(referral_id) ON DELETE SET NULL,
  registration_remarks      TEXT,
  is_active                 BOOLEAN NOT NULL DEFAULT TRUE,
  created_by                UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (age IS NULL OR age >= 18 OR guardian_name IS NOT NULL),
  CHECK (NOT hospital_visit_advised OR advised_service_category IS NOT NULL),
  CHECK (NOT contact_consent OR contact_consent_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_hc_camp_registrations_camp ON healthcare_eye_camp_registrations (eye_camp_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hc_camp_registrations_mobile ON healthcare_eye_camp_registrations (mobile_number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_hc_camp_registrations_camp_mobile_name
  ON healthcare_eye_camp_registrations (eye_camp_id, mobile_number, LOWER(attendee_name))
  WHERE mobile_number IS NOT NULL AND is_active;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_hc_referrals_camp_registration') THEN
    ALTER TABLE healthcare_referrals
      ADD CONSTRAINT fk_hc_referrals_camp_registration
      FOREIGN KEY (camp_registration_id)
      REFERENCES healthcare_eye_camp_registrations(camp_registration_id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_hc_referrals_camp_registration
  ON healthcare_referrals (camp_registration_id) WHERE camp_registration_id IS NOT NULL;

-- 6. Every referral status change (audit + "time to contact" reporting).
CREATE TABLE IF NOT EXISTS healthcare_referral_status_history (
  referral_status_history_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id                 UUID NOT NULL REFERENCES healthcare_referrals(referral_id) ON DELETE CASCADE,
  previous_status             VARCHAR(20),
  new_status                  VARCHAR(20) NOT NULL,
  change_source               VARCHAR(12) NOT NULL DEFAULT 'manual' CHECK (change_source IN ('manual','appointment','system')),
  change_note                 TEXT,
  changed_by_user_id          UUID REFERENCES users(user_id) ON DELETE SET NULL,
  changed_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hc_referral_status_history_referral
  ON healthcare_referral_status_history (referral_id, changed_at DESC);

COMMIT;
