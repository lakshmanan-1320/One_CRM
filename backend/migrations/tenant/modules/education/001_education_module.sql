-- TENANT MODULE MIGRATION: education/001
-- Module: Education & EdTech
-- Tables: courses, counseling_sessions, batches, applications, admissions,
--         document_verifications, fee_structures, fee_installments
-- Context: Tenant database when "education" module is enabled

-- 1. courses
CREATE TABLE IF NOT EXISTS courses (
    course_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(200) NOT NULL,
    code          VARCHAR(100) UNIQUE,
    description   TEXT,
    custom_fields JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_courses_updated_at
    BEFORE UPDATE ON courses
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. counseling_sessions
CREATE TABLE IF NOT EXISTS counseling_sessions (
    session_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id           UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
    counselor_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    scheduled_at      TIMESTAMPTZ NOT NULL,
    outcome           VARCHAR(200),
    notes             TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_counseling_lead ON counseling_sessions (lead_id);
CREATE INDEX IF NOT EXISTS idx_counseling_user ON counseling_sessions (counselor_user_id);

CREATE TRIGGER trg_counseling_sessions_updated_at
    BEFORE UPDATE ON counseling_sessions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. batches
CREATE TABLE IF NOT EXISTS batches (
    batch_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id  UUID NOT NULL REFERENCES courses(course_id) ON DELETE CASCADE,
    name       VARCHAR(180) NOT NULL,
    start_date DATE,
    end_date   DATE,
    status     VARCHAR(50) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_batches_course ON batches (course_id);

CREATE TRIGGER trg_batches_updated_at
    BEFORE UPDATE ON batches
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. applications
CREATE TABLE IF NOT EXISTS applications (
    application_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id            UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
    course_id          UUID REFERENCES courses(course_id) ON DELETE SET NULL,
    application_number VARCHAR(100) NOT NULL UNIQUE,
    status             VARCHAR(60) NOT NULL DEFAULT 'submitted',
    custom_fields      JSONB NOT NULL DEFAULT '{}',
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_applications_lead ON applications (lead_id);
CREATE INDEX IF NOT EXISTS idx_applications_course ON applications (course_id);

CREATE TRIGGER trg_applications_updated_at
    BEFORE UPDATE ON applications
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. admissions
CREATE TABLE IF NOT EXISTS admissions (
    admission_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id   UUID NOT NULL REFERENCES applications(application_id) ON DELETE CASCADE,
    batch_id         UUID REFERENCES batches(batch_id) ON DELETE SET NULL,
    admission_number VARCHAR(100) NOT NULL UNIQUE,
    status           VARCHAR(60) NOT NULL DEFAULT 'active',
    admitted_at      TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admissions_app ON admissions (application_id);
CREATE INDEX IF NOT EXISTS idx_admissions_batch ON admissions (batch_id);

CREATE TRIGGER trg_admissions_updated_at
    BEFORE UPDATE ON admissions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. document_verifications
CREATE TABLE IF NOT EXISTS document_verifications (
    verification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id  UUID NOT NULL REFERENCES applications(application_id) ON DELETE CASCADE,
    document_type   VARCHAR(120) NOT NULL,
    document_id     UUID REFERENCES documents(document_id) ON DELETE SET NULL,
    status          VARCHAR(50) NOT NULL DEFAULT 'pending',
    verified_by     UUID REFERENCES users(user_id) ON DELETE SET NULL,
    verified_at     TIMESTAMPTZ,
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_doc_verifications_app ON document_verifications (application_id);

-- 7. fee_structures
CREATE TABLE IF NOT EXISTS fee_structures (
    fee_structure_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id        UUID REFERENCES courses(course_id) ON DELETE SET NULL,
    name             VARCHAR(160) NOT NULL,
    total_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    metadata         JSONB NOT NULL DEFAULT '{}',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_fee_structures_updated_at
    BEFORE UPDATE ON fee_structures
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. fee_installments
CREATE TABLE IF NOT EXISTS fee_installments (
    installment_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admission_id       UUID NOT NULL REFERENCES admissions(admission_id) ON DELETE CASCADE,
    fee_structure_id   UUID REFERENCES fee_structures(fee_structure_id) ON DELETE SET NULL,
    installment_number INTEGER NOT NULL CHECK (installment_number > 0),
    due_date           DATE NOT NULL,
    amount             NUMERIC(18,2) NOT NULL DEFAULT 0,
    paid_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    status             VARCHAR(50) NOT NULL DEFAULT 'pending',
    paid_at            TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (admission_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_fee_installments_adm ON fee_installments (admission_id);

INSERT INTO schema_migrations (migration_name) VALUES ('education/001_education_module')
    ON CONFLICT (migration_name) DO NOTHING;
