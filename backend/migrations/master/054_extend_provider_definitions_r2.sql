-- Master Migration 054: Extend Provider Definitions for Release 2
-- Additive & idempotent.

ALTER TABLE provider_definitions
    ADD COLUMN IF NOT EXISTS required_platform_env TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS setup_doc_slug VARCHAR(100),
    ADD COLUMN IF NOT EXISTS ui_metadata JSONB NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS allowed_hosts TEXT[] NOT NULL DEFAULT '{}';

-- Update all provider definitions with their R2 metadata, env requirements, allowed hosts, and UI metadata
UPDATE provider_definitions
SET
    auth_type = 'public_key',
    required_platform_env = '{}',
    setup_doc_slug = 'website-forms',
    allowed_hosts = '{}',
    ui_metadata = '{
        "description": "Embed custom lead capture forms on external websites.",
        "badge": "Core",
        "supportsFieldMapping": false,
        "docsUrl": "/docs/integrations/website-forms"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'website_form';

UPDATE provider_definitions
SET
    auth_type = 'hmac_sha256',
    required_platform_env = '{}',
    setup_doc_slug = 'webhooks',
    allowed_hosts = '{}',
    ui_metadata = '{
        "description": "Receive signed lead payloads from external backends with HMAC-SHA256 verification.",
        "badge": "Core",
        "supportsFieldMapping": false,
        "docsUrl": "/docs/integrations/webhooks"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'webhook';

UPDATE provider_definitions
SET
    auth_type = 'none',
    required_platform_env = '{}',
    setup_doc_slug = 'csv-import',
    allowed_hosts = '{}',
    ui_metadata = '{
        "description": "Batch import leads from CSV/Excel files with column mapping and duplicate detection.",
        "badge": "Core",
        "supportsFieldMapping": true,
        "docsUrl": "/docs/integrations/csv-import"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'csv_import';

UPDATE provider_definitions
SET
    auth_type = 'inbound_webhook',
    default_enabled = false,
    capabilities = '["apps_script", "oauth_polling", "field_mapping", "test_ping"]'::jsonb,
    required_platform_env = '{}',
    setup_doc_slug = 'google-sheets',
    allowed_hosts = '{"sheets.googleapis.com", "oauth2.googleapis.com", "www.googleapis.com"}',
    ui_metadata = '{
        "description": "Ingest leads in real-time from Google Sheets using copy-paste Apps Script or OAuth polling.",
        "badge": "Productivity",
        "supportsFieldMapping": true,
        "supportsAppsScript": true,
        "supportsOAuth": true,
        "oauthRequiredEnv": ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
        "docsUrl": "/docs/integrations/google-sheets"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'google_sheets';

UPDATE provider_definitions
SET
    auth_type = 'oauth2',
    default_enabled = false,
    capabilities = '["oauth2", "webhook_sync", "realtime", "field_discovery"]'::jsonb,
    required_platform_env = '{"META_APP_ID", "META_APP_SECRET", "META_WEBHOOK_VERIFY_TOKEN"}',
    setup_doc_slug = 'meta-lead-ads',
    allowed_hosts = '{"graph.facebook.com"}',
    ui_metadata = '{
        "description": "Capture leads from Facebook and Instagram lead generation ads in real time.",
        "badge": "Advertising",
        "supportsFieldMapping": true,
        "supportsFieldDiscovery": true,
        "docsUrl": "/docs/integrations/meta-lead-ads"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'meta_lead_ads';

UPDATE provider_definitions
SET
    auth_type = 'inbound_webhook',
    default_enabled = false,
    capabilities = '["webhook_key", "realtime", "field_mapping"]'::jsonb,
    required_platform_env = '{"GOOGLE_ADS_DEVELOPER_TOKEN"}',
    setup_doc_slug = 'google-ads',
    allowed_hosts = '{"googleads.googleapis.com"}',
    ui_metadata = '{
        "description": "Receive webhook notifications directly from Google Ads lead form extensions.",
        "badge": "Advertising",
        "supportsFieldMapping": true,
        "docsUrl": "/docs/integrations/google-ads"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'google_ads';

UPDATE provider_definitions
SET
    auth_type = 'oauth2',
    default_enabled = false,
    capabilities = '["oauth2", "lead_sync", "field_discovery"]'::jsonb,
    required_platform_env = '{"LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"}',
    setup_doc_slug = 'linkedin-lead-gen',
    allowed_hosts = '{"api.linkedin.com", "www.linkedin.com"}',
    ui_metadata = '{
        "description": "Sync leads from LinkedIn Lead Gen Forms with auto-refreshing OAuth tokens.",
        "badge": "Advertising",
        "supportsFieldMapping": true,
        "supportsFieldDiscovery": true,
        "docsUrl": "/docs/integrations/linkedin-lead-gen"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'linkedin_lead_gen';

UPDATE provider_definitions
SET
    auth_type = 'inbound_webhook',
    default_enabled = false,
    capabilities = '["webhook_verify", "inbound_first_contact"]'::jsonb,
    required_platform_env = '{"WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"}',
    setup_doc_slug = 'whatsapp-cloud',
    allowed_hosts = '{"graph.facebook.com"}',
    ui_metadata = '{
        "description": "Turn first-time incoming WhatsApp messages into qualified leads automatically.",
        "badge": "Messaging",
        "supportsFieldMapping": false,
        "docsUrl": "/docs/integrations/whatsapp-cloud"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'whatsapp_cloud';

UPDATE provider_definitions
SET
    auth_type = 'inbound_webhook',
    default_enabled = false,
    capabilities = '["mailbox_forwarding", "inbound_webhook", "email_parser"]'::jsonb,
    required_platform_env = '{"INBOUND_EMAIL_DOMAIN"}',
    setup_doc_slug = 'email-to-lead',
    allowed_hosts = '{}',
    ui_metadata = '{
        "description": "Convert incoming customer inquiry emails into leads via webhook forwarding or mailbox sync.",
        "badge": "Email",
        "supportsFieldMapping": true,
        "docsUrl": "/docs/integrations/email-to-lead"
    }'::jsonb,
    updated_at = NOW()
WHERE provider_code = 'email_to_lead';
