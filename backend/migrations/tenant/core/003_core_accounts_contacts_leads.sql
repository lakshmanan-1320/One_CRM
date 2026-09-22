-- TENANT CORE MIGRATION: 003
-- Domain: Accounts, Contacts, Leads & Conversions
-- Tables: accounts, contacts, account_contacts, lead_sources, leads, lead_conversions
-- Context: Every dedicated tenant database

-- 1. accounts
CREATE TABLE IF NOT EXISTS accounts (
    account_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    company_name  VARCHAR(220) NOT NULL,
    industry      VARCHAR(120),
    email         VARCHAR(320),
    phone         VARCHAR(40),
    website       TEXT,
    address       JSONB NOT NULL DEFAULT '{}',
    status        VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'archived')),
    custom_fields JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounts_owner ON accounts (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_accounts_name ON accounts (company_name);

DROP TRIGGER IF EXISTS trg_accounts_updated_at ON accounts;
CREATE TRIGGER trg_accounts_updated_at
    BEFORE UPDATE ON accounts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. contacts
CREATE TABLE IF NOT EXISTS contacts (
    contact_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id  UUID REFERENCES users(user_id) ON DELETE SET NULL,
    account_id     UUID REFERENCES accounts(account_id) ON DELETE SET NULL,
    name           VARCHAR(240) NOT NULL,
    email          VARCHAR(320),
    phone          VARCHAR(40),
    mobile         VARCHAR(40),
    status         VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'archived')),
    custom_fields  JSONB NOT NULL DEFAULT '{}',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contacts_owner ON contacts (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_contacts_account ON contacts (account_id);
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts (LOWER(email));

DROP TRIGGER IF EXISTS trg_contacts_updated_at ON contacts;
CREATE TRIGGER trg_contacts_updated_at
    BEFORE UPDATE ON contacts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. account_contacts
CREATE TABLE IF NOT EXISTS account_contacts (
    account_id         UUID NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    contact_id         UUID NOT NULL REFERENCES contacts(contact_id) ON DELETE CASCADE,
    relationship_type  VARCHAR(80),
    is_primary         BOOLEAN NOT NULL DEFAULT false,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (account_id, contact_id)
);

-- 4. lead_sources
CREATE TABLE IF NOT EXISTS lead_sources (
    lead_source_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_code    VARCHAR(100) NOT NULL UNIQUE,
    name           VARCHAR(150) NOT NULL,
    source_type    VARCHAR(60) NOT NULL,
    active         BOOLEAN NOT NULL DEFAULT true,
    configuration  JSONB NOT NULL DEFAULT '{}',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. leads
CREATE TABLE IF NOT EXISTS leads (
    lead_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id     UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    account_id     UUID REFERENCES accounts(account_id) ON DELETE SET NULL,
    owner_user_id  UUID REFERENCES users(user_id) ON DELETE SET NULL,
    source_id      UUID REFERENCES lead_sources(lead_source_id) ON DELETE SET NULL,
    name           VARCHAR(240) NOT NULL,
    email          VARCHAR(320),
    phone          VARCHAR(40),
    source         VARCHAR(120),
    status         VARCHAR(80) NOT NULL DEFAULT 'new',
    score          NUMERIC(8,2),
    captured_at    TIMESTAMPTZ,
    converted_at   TIMESTAMPTZ,
    custom_fields  JSONB NOT NULL DEFAULT '{}',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_owner ON leads (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads (status);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads (LOWER(email));

DROP TRIGGER IF EXISTS trg_leads_updated_at ON leads;
CREATE TRIGGER trg_leads_updated_at
    BEFORE UPDATE ON leads
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. lead_conversions
CREATE TABLE IF NOT EXISTS lead_conversions (
    conversion_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id          UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
    contact_id       UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    account_id       UUID REFERENCES accounts(account_id) ON DELETE SET NULL,
    opportunity_id   UUID,
    deal_id          UUID,
    converted_by     UUID REFERENCES users(user_id) ON DELETE SET NULL,
    converted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    mapping_snapshot JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_lead_conversions_lead ON lead_conversions (lead_id);

INSERT INTO schema_migrations (migration_name) VALUES ('003_core_accounts_contacts_leads')
    ON CONFLICT (migration_name) DO NOTHING;
