-- Migration 046: Top up lead source catalog
-- Additive and idempotent: tops up the 33 standard lead sources using real table columns
-- Table: lead_sources (source_code, name, source_type, active, configuration)

INSERT INTO lead_sources (source_code, name, source_type, active, configuration)
VALUES
    ('meta_ads', 'Meta Ads', 'digital_ads', true, '{"provider": "meta"}'::jsonb),
    ('google_ads', 'Google Ads', 'digital_ads', true, '{"provider": "google"}'::jsonb),
    ('linkedin_ads', 'LinkedIn Ads', 'digital_ads', true, '{"provider": "linkedin"}'::jsonb),
    ('instagram_organic', 'Instagram Organic', 'social_organic', true, '{}'::jsonb),
    ('facebook_organic', 'Facebook Organic', 'social_organic', true, '{}'::jsonb),
    ('linkedin_organic', 'LinkedIn Organic', 'social_organic', true, '{}'::jsonb),
    ('google_organic', 'Google Organic', 'search_organic', true, '{}'::jsonb),
    ('x_organic', 'X (Twitter) Organic', 'social_organic', true, '{}'::jsonb),
    ('youtube_organic', 'YouTube Organic', 'social_organic', true, '{}'::jsonb),
    ('website', 'Website', 'digital_web', true, '{}'::jsonb),
    ('landing_page', 'Landing Page', 'digital_web', true, '{}'::jsonb),
    ('web_form', 'Web Form', 'digital_web', true, '{}'::jsonb),
    ('whatsapp', 'WhatsApp', 'messaging', true, '{}'::jsonb),
    ('sms', 'SMS', 'messaging', true, '{}'::jsonb),
    ('chat', 'Live Chat', 'messaging', true, '{}'::jsonb),
    ('email_campaign', 'Email Campaign', 'marketing', true, '{}'::jsonb),
    ('phone_call', 'Phone Call', 'direct', true, '{}'::jsonb),
    ('inbound_call', 'Inbound Call', 'direct', true, '{}'::jsonb),
    ('outbound_call', 'Outbound Call', 'direct', true, '{}'::jsonb),
    ('referral', 'Referral', 'referral', true, '{}'::jsonb),
    ('partner', 'Partner', 'partner', true, '{}'::jsonb),
    ('event', 'Event', 'event', true, '{}'::jsonb),
    ('trade_show', 'Trade Show', 'event', true, '{}'::jsonb),
    ('webinar', 'Webinar', 'event', true, '{}'::jsonb),
    ('walk_in', 'Walk In', 'direct', true, '{}'::jsonb),
    ('third_party_portal', 'Third Party Portal', 'partner', true, '{}'::jsonb),
    ('marketplace', 'Marketplace', 'partner', true, '{}'::jsonb),
    ('csv_import', 'CSV Import', 'import', true, '{}'::jsonb),
    ('api', 'API Integration', 'integration', true, '{}'::jsonb),
    ('webhook', 'Webhook', 'integration', true, '{}'::jsonb),
    ('manual', 'Manual Entry', 'direct', true, '{}'::jsonb),
    ('other', 'Other', 'other', true, '{}'::jsonb),
    ('unknown', 'Unknown', 'unknown', true, '{}'::jsonb)
ON CONFLICT (source_code) DO NOTHING;

INSERT INTO schema_migrations (migration_name)
VALUES ('046_top_up_lead_sources')
ON CONFLICT (migration_name) DO NOTHING;
