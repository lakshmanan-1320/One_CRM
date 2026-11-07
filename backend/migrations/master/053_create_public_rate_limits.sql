-- Master Migration 053: Distributed Public Rate Limits Table and Provider Allowlist Extension
-- Additive & idempotent.

CREATE TABLE IF NOT EXISTS public_rate_limits (
    key         VARCHAR(255) PRIMARY KEY,
    total_hits  INTEGER NOT NULL DEFAULT 1,
    reset_at    TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_public_rate_limits_reset ON public_rate_limits (reset_at);

-- Add allowed_hosts column to provider_definitions for outbound SSRF protection
ALTER TABLE provider_definitions
    ADD COLUMN IF NOT EXISTS allowed_hosts TEXT[] NOT NULL DEFAULT '{}';

-- Seed allowed_hosts for website_form CAPTCHA providers
UPDATE provider_definitions
SET allowed_hosts = ARRAY['challenges.cloudflare.com', 'www.google.com', 'recaptcha.net', 'api.hcaptcha.com', 'hcaptcha.com']
WHERE provider_code = 'website_form';
