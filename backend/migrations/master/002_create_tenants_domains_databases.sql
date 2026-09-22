-- MASTER DATABASE MIGRATION: 002
-- Tables: tenants, tenant_domains, tenant_databases
-- Context: Unified_CRM (Master Database only)

CREATE TABLE IF NOT EXISTS tenants (
    tenant_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_name     VARCHAR(200) NOT NULL,
    company_code    VARCHAR(80) UNIQUE NOT NULL,
    tenant_slug     VARCHAR(120) NOT NULL UNIQUE,
    industry_type   VARCHAR(100),
    company_email   VARCHAR(255) NOT NULL,
    company_phone   VARCHAR(50) NOT NULL,
    website         VARCHAR(255),
    address         TEXT,
    city            VARCHAR(100),
    state           VARCHAR(100),
    country         VARCHAR(100) NOT NULL DEFAULT 'India',
    postal_code     VARCHAR(30),
    tenant_status   VARCHAR(30) NOT NULL DEFAULT 'PROVISIONING'
        CHECK (tenant_status IN ('PROVISIONING', 'ACTIVE', 'SUSPENDED', 'DISABLED', 'FAILED')),
    timezone        VARCHAR(80) NOT NULL DEFAULT 'Asia/Kolkata',
    currency        VARCHAR(10) NOT NULL DEFAULT 'INR',
    settings        JSONB NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenants_company_code ON tenants (company_code);

CREATE TRIGGER trg_tenants_updated_at
    BEFORE UPDATE ON tenants
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ── tenant_domains ──────────────────────────────────────────────────────────
-- One tenant can have multiple domains (primary subdomain + optional custom).
CREATE TABLE IF NOT EXISTS tenant_domains (
    tenant_domain_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    domain           VARCHAR(255) NOT NULL UNIQUE,   -- e.g. "clienta.yourcrm.com" or "clienta.localhost"
    domain_type      VARCHAR(30) NOT NULL DEFAULT 'subdomain'
        CHECK (domain_type IN ('subdomain', 'custom')),
    is_primary       BOOLEAN NOT NULL DEFAULT false,
    domain_status    VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (domain_status IN ('active', 'inactive')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_domains_domain ON tenant_domains (domain);
CREATE INDEX IF NOT EXISTS idx_tenant_domains_tenant_id ON tenant_domains (tenant_id);

CREATE TRIGGER trg_tenant_domains_updated_at
    BEFORE UPDATE ON tenant_domains
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ── tenant_databases ─────────────────────────────────────────────────────────
-- Stores metadata about each tenant's dedicated database.
-- NEVER stores raw passwords — only a secret reference key.
CREATE TABLE IF NOT EXISTS tenant_databases (
    tenant_database_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id                UUID NOT NULL UNIQUE REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    database_name            VARCHAR(120) NOT NULL UNIQUE,   -- e.g. "tenant_8f7c3e21"
    database_host            VARCHAR(255) NOT NULL,
    database_port            INTEGER NOT NULL DEFAULT 5432,
    -- Reference to an env var name or secret-manager key, NOT the actual credential:
    database_secret_reference VARCHAR(255) NOT NULL,
    database_status          VARCHAR(30) NOT NULL DEFAULT 'PROVISIONING'
        CHECK (database_status IN ('PROVISIONING', 'ACTIVE', 'UNAVAILABLE', 'MIGRATION_FAILED', 'DISABLED')),
    migration_version        INTEGER NOT NULL DEFAULT 0,  -- high-level summary only; schema_migrations is authoritative
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_tenant_databases_updated_at
    BEFORE UPDATE ON tenant_databases
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO schema_migrations (migration_name) VALUES ('002_create_tenants_domains_databases')
    ON CONFLICT (migration_name) DO NOTHING;
