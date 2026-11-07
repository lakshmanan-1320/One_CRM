-- Tenant Migration 052: Add Meta & Google Ads Configuration, Indices, and Sources
-- Additive & idempotent.

-- 1. Ensure indices on leads table for fast external ID and integration lookups
CREATE INDEX IF NOT EXISTS idx_leads_external_id ON leads (external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leads_integration_id ON leads (integration_id) WHERE integration_id IS NOT NULL;

-- 2. Seed dedicated lead sources if not already present
INSERT INTO lead_sources (source_code, name, source_type, active, configuration)
VALUES
    ('meta_lead_ads', 'Meta Lead Ads', 'digital_ads', true, '{"provider": "meta_lead_ads", "auto_managed": true}'::jsonb),
    ('google_ads_lead_form', 'Google Ads Lead Form', 'digital_ads', true, '{"provider": "google_ads", "auto_managed": true}'::jsonb)
ON CONFLICT (source_code) DO NOTHING;

-- 3. Register migration in schema_migrations
INSERT INTO schema_migrations (migration_name) VALUES ('052_add_meta_google_ads_configs')
    ON CONFLICT (migration_name) DO NOTHING;
