-- MASTER DATABASE MIGRATION: 003
-- Tables: plans, subscriptions, module_definitions, tenant_features, tenant_settings
-- Context: Unified_CRM (Master Database only)

CREATE TABLE IF NOT EXISTS plans (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(120) NOT NULL UNIQUE,
    code              VARCHAR(80) NOT NULL UNIQUE,
    description       TEXT,
    price             NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK(price >= 0),
    billing_cycle     VARCHAR(30) NOT NULL DEFAULT 'monthly',
    user_limit        INT,
    storage_limit_mb  BIGINT,
    module_access     JSONB NOT NULL DEFAULT '{}',
    limits            JSONB NOT NULL DEFAULT '{}',
    is_active         BOOLEAN NOT NULL DEFAULT true,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_plans_updated_at
    BEFORE UPDATE ON plans
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS subscriptions (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id                UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    plan_id                  UUID NOT NULL REFERENCES plans(id),
    status                   VARCHAR(30) NOT NULL DEFAULT 'active',
    starts_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at                  TIMESTAMPTZ,
    auto_renew               BOOLEAN NOT NULL DEFAULT true,
    external_subscription_id VARCHAR(200),
    metadata                 JSONB NOT NULL DEFAULT '{}',
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK(ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant ON subscriptions (tenant_id);

CREATE TRIGGER trg_subscriptions_updated_at
    BEFORE UPDATE ON subscriptions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS module_definitions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code          VARCHAR(100) NOT NULL UNIQUE,
    name          VARCHAR(150) NOT NULL,
    description   TEXT,
    module_type   VARCHAR(50) NOT NULL DEFAULT 'industry',
    active        BOOLEAN NOT NULL DEFAULT true,
    configuration JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_module_definitions_updated_at
    BEFORE UPDATE ON module_definitions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS tenant_features (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    module_id     UUID REFERENCES module_definitions(id) ON DELETE SET NULL,
    feature_code  VARCHAR(120) NOT NULL,
    enabled       BOOLEAN NOT NULL DEFAULT false,
    configuration JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, feature_code)
);

CREATE INDEX IF NOT EXISTS idx_tenant_features_tenant ON tenant_features (tenant_id);

CREATE TRIGGER trg_tenant_features_updated_at
    BEFORE UPDATE ON tenant_features
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS tenant_settings (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    setting_key   VARCHAR(160) NOT NULL,
    setting_value JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, setting_key)
);

CREATE INDEX IF NOT EXISTS idx_tenant_settings_tenant ON tenant_settings (tenant_id);

CREATE TRIGGER trg_tenant_settings_updated_at
    BEFORE UPDATE ON tenant_settings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO schema_migrations (migration_name) VALUES ('003_create_plans_subscriptions_modules')
    ON CONFLICT (migration_name) DO NOTHING;
