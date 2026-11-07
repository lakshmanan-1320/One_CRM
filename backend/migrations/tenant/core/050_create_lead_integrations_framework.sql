-- Tenant Migration 050: Lead Integrations Framework
-- Additive & idempotent: provides integration pipelines, secrets at rest, event auditing, and permissions.

-- 1. Extend integrations table
ALTER TABLE integrations DROP CONSTRAINT IF EXISTS integrations_provider_integration_type_key;
ALTER TABLE integrations ALTER COLUMN provider DROP NOT NULL;
ALTER TABLE integrations ALTER COLUMN integration_type DROP NOT NULL;

ALTER TABLE integrations
    ADD COLUMN IF NOT EXISTS provider_code VARCHAR(80),
    ADD COLUMN IF NOT EXISTS name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS lead_source_id UUID REFERENCES lead_sources(lead_source_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS assignment_mode VARCHAR(40) NOT NULL DEFAULT 'unassigned',
    ADD COLUMN IF NOT EXISTS assignment_config JSONB NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS field_mapping JSONB NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS allowed_domains TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS public_key VARCHAR(120),
    ADD COLUMN IF NOT EXISTS last_event_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_error TEXT,
    ADD COLUMN IF NOT EXISTS created_by UUID,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- Update provider_code if null and provider exists
UPDATE integrations
SET provider_code = provider
WHERE provider_code IS NULL AND provider IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_integrations_provider ON integrations (provider_code);
CREATE INDEX IF NOT EXISTS idx_integrations_public_key ON integrations (public_key);

-- 2. Create integration_secrets table for AES-256-GCM encrypted secrets at rest
CREATE TABLE IF NOT EXISTS integration_secrets (
    secret_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    integration_id      UUID NOT NULL REFERENCES integrations(integration_id) ON DELETE CASCADE,
    kind                VARCHAR(50) NOT NULL DEFAULT 'signing_secret',
    ciphertext          TEXT NOT NULL,
    iv                  VARCHAR(60) NOT NULL,
    tag                 VARCHAR(60) NOT NULL,
    key_version         VARCHAR(20) NOT NULL DEFAULT 'v1',
    masked_tail         VARCHAR(10) NOT NULL,
    previous_ciphertext TEXT,
    previous_iv         VARCHAR(60),
    previous_tag        VARCHAR(60),
    previous_expires_at TIMESTAMPTZ,
    rotated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_integration_secrets_kind UNIQUE (integration_id, kind)
);

-- 3. Create integration_events table for idempotency and audit tracking
CREATE TABLE IF NOT EXISTS integration_events (
    event_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    integration_id      UUID NOT NULL REFERENCES integrations(integration_id) ON DELETE CASCADE,
    idempotency_key     VARCHAR(255) NOT NULL,
    received_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status              VARCHAR(40) NOT NULL, -- received, processed, duplicate, rejected, failed
    error_code          VARCHAR(80),
    error_message       TEXT,
    payload_redacted    JSONB NOT NULL DEFAULT '{}',
    lead_id             UUID,
    attempts            INTEGER NOT NULL DEFAULT 1,
    next_retry_at       TIMESTAMPTZ,
    signature_valid     BOOLEAN,
    source_ip           VARCHAR(80),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_integration_events_idempotency UNIQUE (integration_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_integration_events_status ON integration_events (integration_id, status, created_at DESC);

-- 4. Extend leads table with integration linkage
ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS external_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS integration_id UUID REFERENCES integrations(integration_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_leads_external_id ON leads (external_id);
CREATE INDEX IF NOT EXISTS idx_leads_integration_id ON leads (integration_id);

-- 5. Seed permissions: leads.manage_integrations and leads.view_integration_events
INSERT INTO permissions (permission_code, module_name, action_name, is_system)
VALUES
    ('leads.manage_integrations', 'leads', 'manage_integrations', true),
    ('leads.view_integration_events', 'leads', 'view_integration_events', true)
ON CONFLICT (permission_code) DO NOTHING;

-- Grant permissions to client_admin
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin'
  AND p.permission_code IN ('leads.manage_integrations', 'leads.view_integration_events')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 6. Add navigation submenu for Integrations under Leads
INSERT INTO client_navigation_submenus (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
VALUES ('leads', 'integrations', 'Integrations', '/module/leads?tab=integrations', 5, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
    submenu_label = EXCLUDED.submenu_label,
    submenu_path = EXCLUDED.submenu_path,
    sort_order = EXCLUDED.sort_order,
    is_active = true;

-- 7. Record migration
INSERT INTO schema_migrations (migration_name)
VALUES ('050_create_lead_integrations_framework')
ON CONFLICT (migration_name) DO NOTHING;
