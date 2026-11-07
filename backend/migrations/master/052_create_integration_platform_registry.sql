-- Master Migration 052: Platform Integration Registry & Key Lookup
-- Additive & idempotent.

-- 1. provider_definitions: data-driven registry of integration providers
CREATE TABLE IF NOT EXISTS provider_definitions (
    provider_code   VARCHAR(80) PRIMARY KEY,
    name            VARCHAR(120) NOT NULL,
    category        VARCHAR(80) NOT NULL,
    capabilities    JSONB NOT NULL DEFAULT '[]',
    auth_type       VARCHAR(50) NOT NULL,
    default_enabled BOOLEAN NOT NULL DEFAULT false,
    release         INTEGER NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed all providers
INSERT INTO provider_definitions (provider_code, name, category, capabilities, auth_type, default_enabled, release)
VALUES
    ('website_form', 'Website Lead Form', 'forms', '["inbound_intake", "cors", "honeypot"]'::jsonb, 'public_key', true, 1),
    ('webhook', 'Custom Signed Webhook', 'webhooks', '["inbound_intake", "hmac_sha256", "custom_headers"]'::jsonb, 'hmac_sha256', true, 1),
    ('csv_import', 'CSV / Excel Lead Import', 'files', '["batch_import", "field_mapping", "preview"]'::jsonb, 'session', true, 1),
    ('meta_lead_ads', 'Meta Lead Ads', 'ads', '["oauth2", "webhook_sync", "realtime"]'::jsonb, 'oauth2', false, 2),
    ('google_ads', 'Google Ads Lead Form', 'ads', '["webhook_key", "realtime"]'::jsonb, 'api_key', false, 2),
    ('linkedin_lead_gen', 'LinkedIn Lead Gen Forms', 'ads', '["oauth2", "webhook_sync"]'::jsonb, 'oauth2', false, 2),
    ('whatsapp_cloud', 'WhatsApp Cloud API', 'messaging', '["webhook_verify", "bidirectional"]'::jsonb, 'token', false, 2),
    ('google_sheets', 'Google Sheets Sync', 'productivity', '["service_account", "polling"]'::jsonb, 'service_account', false, 2),
    ('email_to_lead', 'Inbound Email to Lead', 'email', '["mailbox_forwarding", "parser"]'::jsonb, 'forwarding', false, 2)
ON CONFLICT (provider_code) DO UPDATE SET
    name = EXCLUDED.name,
    category = EXCLUDED.category,
    capabilities = EXCLUDED.capabilities,
    auth_type = EXCLUDED.auth_type,
    release = EXCLUDED.release,
    updated_at = NOW();

-- 2. tenant_provider_overrides: allows platform super-admin to toggle provider per tenant
CREATE TABLE IF NOT EXISTS tenant_provider_overrides (
    tenant_id       UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    provider_code   VARCHAR(80) NOT NULL REFERENCES provider_definitions(provider_code) ON DELETE CASCADE,
    enabled         BOOLEAN NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, provider_code)
);

-- 3. integration_key_lookup: global public key registry for ultra-fast, zero-spoof tenant resolution
CREATE TABLE IF NOT EXISTS integration_key_lookup (
    public_key      VARCHAR(120) PRIMARY KEY,
    tenant_id       UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    integration_id  UUID NOT NULL,
    provider_code   VARCHAR(80) NOT NULL REFERENCES provider_definitions(provider_code) ON DELETE CASCADE,
    revoked_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_integration_key_lookup_tenant ON integration_key_lookup (tenant_id, integration_id);
