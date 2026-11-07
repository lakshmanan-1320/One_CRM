-- Master Migration 056: Register and Confirm Meta Lead Ads & Google Ads Providers
-- Additive & idempotent.

INSERT INTO provider_definitions (
    provider_code,
    name,
    category,
    capabilities,
    auth_type,
    default_enabled,
    release,
    required_platform_env,
    setup_doc_slug,
    allowed_hosts,
    ui_metadata
) VALUES
(
    'meta_lead_ads',
    'Meta Lead Ads',
    'ads',
    '["oauth2", "webhook_sync", "realtime", "field_discovery"]'::jsonb,
    'oauth2',
    false,
    2,
    '{"META_APP_ID", "META_APP_SECRET", "META_WEBHOOK_VERIFY_TOKEN"}',
    'meta-lead-ads',
    '{"graph.facebook.com"}',
    '{
        "description": "Capture leads from Facebook and Instagram lead generation ads in real time.",
        "badge": "Advertising",
        "supportsFieldMapping": true,
        "supportsFieldDiscovery": true,
        "docsUrl": "/docs/integrations/meta-lead-ads"
    }'::jsonb
),
(
    'google_ads',
    'Google Ads Lead Form',
    'ads',
    '["webhook_key", "realtime", "field_mapping"]'::jsonb,
    'inbound_webhook',
    false,
    2,
    '{"GOOGLE_ADS_DEVELOPER_TOKEN"}',
    'google-ads',
    '{"googleads.googleapis.com"}',
    '{
        "description": "Receive webhook notifications directly from Google Ads lead form extensions.",
        "badge": "Advertising",
        "supportsFieldMapping": true,
        "docsUrl": "/docs/integrations/google-ads"
    }'::jsonb
)
ON CONFLICT (provider_code) DO UPDATE SET
    name = EXCLUDED.name,
    category = EXCLUDED.category,
    capabilities = EXCLUDED.capabilities,
    auth_type = EXCLUDED.auth_type,
    release = EXCLUDED.release,
    required_platform_env = EXCLUDED.required_platform_env,
    setup_doc_slug = EXCLUDED.setup_doc_slug,
    allowed_hosts = EXCLUDED.allowed_hosts,
    ui_metadata = EXCLUDED.ui_metadata,
    updated_at = NOW();
