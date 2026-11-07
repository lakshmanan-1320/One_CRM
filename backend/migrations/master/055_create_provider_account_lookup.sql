-- Master Migration 055: Create Provider Account Lookup Table
-- Additive & idempotent.

CREATE TABLE IF NOT EXISTS provider_account_lookup (
    lookup_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_code       VARCHAR(80) NOT NULL REFERENCES provider_definitions(provider_code) ON DELETE CASCADE,
    external_account_id VARCHAR(255) NOT NULL,
    tenant_id           UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    integration_id      UUID NOT NULL,
    metadata            JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider_code, external_account_id)
);

CREATE INDEX IF NOT EXISTS idx_provider_account_lookup_tenant ON provider_account_lookup (tenant_id, integration_id);
CREATE INDEX IF NOT EXISTS idx_provider_account_lookup_external ON provider_account_lookup (provider_code, external_account_id);
