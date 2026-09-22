-- TENANT MODULE MIGRATION: bfsi/001
-- Module: BFSI (Banking, Financial Services & Insurance)
-- Tables: customer_profiles, onboarding_requests, kyc_records, account_requests,
--         service_requests, loan_leads, loan_applications, product_recommendations
-- Context: Tenant database when "bfsi" module is enabled

-- 1. customer_profiles
CREATE TABLE IF NOT EXISTS customer_profiles (
    customer_profile_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id          UUID NOT NULL REFERENCES contacts(contact_id) ON DELETE CASCADE,
    customer_number     VARCHAR(100) NOT NULL UNIQUE,
    customer_type       VARCHAR(80),
    risk_metadata       JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_profiles_contact ON customer_profiles (contact_id);

CREATE TRIGGER trg_customer_profiles_updated_at
    BEFORE UPDATE ON customer_profiles
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. onboarding_requests
CREATE TABLE IF NOT EXISTS onboarding_requests (
    request_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id   UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    status       VARCHAR(60) NOT NULL DEFAULT 'pending',
    request_data JSONB NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_onboarding_requests_contact ON onboarding_requests (contact_id);

CREATE TRIGGER trg_onboarding_requests_updated_at
    BEFORE UPDATE ON onboarding_requests
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. kyc_records
CREATE TABLE IF NOT EXISTS kyc_records (
    kyc_id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_profile_id      UUID NOT NULL REFERENCES customer_profiles(customer_profile_id) ON DELETE CASCADE,
    kyc_type                 VARCHAR(80) NOT NULL,
    status                   VARCHAR(50) NOT NULL DEFAULT 'pending',
    verified_at              TIMESTAMPTZ,
    verified_by              UUID REFERENCES users(user_id) ON DELETE SET NULL,
    sensitive_data_encrypted TEXT,
    document_ids             JSONB NOT NULL DEFAULT '[]',
    metadata                 JSONB NOT NULL DEFAULT '{}',
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kyc_customer ON kyc_records (customer_profile_id);

CREATE TRIGGER trg_kyc_records_updated_at
    BEFORE UPDATE ON kyc_records
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. account_requests
CREATE TABLE IF NOT EXISTS account_requests (
    request_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_profile_id UUID NOT NULL REFERENCES customer_profiles(customer_profile_id) ON DELETE CASCADE,
    account_type        VARCHAR(100) NOT NULL,
    status              VARCHAR(60) NOT NULL DEFAULT 'pending',
    request_data        JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_account_requests_customer ON account_requests (customer_profile_id);

CREATE TRIGGER trg_account_requests_updated_at
    BEFORE UPDATE ON account_requests
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. service_requests
CREATE TABLE IF NOT EXISTS service_requests (
    request_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_profile_id UUID NOT NULL REFERENCES customer_profiles(customer_profile_id) ON DELETE CASCADE,
    service_type        VARCHAR(120) NOT NULL,
    status              VARCHAR(60) NOT NULL DEFAULT 'open',
    details             JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_requests_customer ON service_requests (customer_profile_id);

CREATE TRIGGER trg_service_requests_updated_at
    BEFORE UPDATE ON service_requests
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. loan_leads
CREATE TABLE IF NOT EXISTS loan_leads (
    loan_lead_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id       UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    owner_user_id    UUID REFERENCES users(user_id) ON DELETE SET NULL,
    loan_type        VARCHAR(120),
    requested_amount NUMERIC(18,2),
    status           VARCHAR(60) NOT NULL DEFAULT 'new',
    custom_fields    JSONB NOT NULL DEFAULT '{}',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loan_leads_contact ON loan_leads (contact_id);

CREATE TRIGGER trg_loan_leads_updated_at
    BEFORE UPDATE ON loan_leads
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. loan_applications
CREATE TABLE IF NOT EXISTS loan_applications (
    application_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    loan_lead_id        UUID REFERENCES loan_leads(loan_lead_id) ON DELETE SET NULL,
    customer_profile_id UUID REFERENCES customer_profiles(customer_profile_id) ON DELETE SET NULL,
    application_number  VARCHAR(100) NOT NULL UNIQUE,
    requested_amount    NUMERIC(18,2),
    approved_amount     NUMERIC(18,2),
    status              VARCHAR(60) NOT NULL DEFAULT 'submitted',
    decision_data       JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loan_apps_customer ON loan_applications (customer_profile_id);

CREATE TRIGGER trg_loan_applications_updated_at
    BEFORE UPDATE ON loan_applications
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. product_recommendations
CREATE TABLE IF NOT EXISTS product_recommendations (
    recommendation_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_profile_id   UUID NOT NULL REFERENCES customer_profiles(customer_profile_id) ON DELETE CASCADE,
    product_code          VARCHAR(120) NOT NULL,
    recommendation_reason TEXT,
    status                VARCHAR(50) NOT NULL DEFAULT 'recommended',
    metadata              JSONB NOT NULL DEFAULT '{}',
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prod_rec_customer ON product_recommendations (customer_profile_id);

INSERT INTO schema_migrations (migration_name) VALUES ('bfsi/001_bfsi_module')
    ON CONFLICT (migration_name) DO NOTHING;
