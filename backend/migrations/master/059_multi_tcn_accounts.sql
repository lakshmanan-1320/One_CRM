-- MASTER MIGRATION: 059
-- Domain: Calling (TCN) - Multi-account support.
--         Super Admin can configure N TCN accounts per company, each with its
--         own Client ID / Secret, region settings, fallback refresh token,
--         and caller ID profiles (lines).

-- 1. Table for N TCN accounts per tenant
CREATE TABLE IF NOT EXISTS public.tenant_call_accounts (
  account_id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                        UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  name                             TEXT NOT NULL DEFAULT 'Default',
  client_id                        TEXT NOT NULL,
  client_secret_encrypted         TEXT NOT NULL,
  fallback_refresh_token_encrypted TEXT,
  auth_url                         TEXT NOT NULL DEFAULT 'https://auth.tcn.com/authorize',
  token_url                        TEXT NOT NULL DEFAULT 'https://auth.tcn.com/oauth/token',
  api_base_url                     TEXT NOT NULL DEFAULT 'https://api.bom.tcn.com',
  sip_domain                       TEXT NOT NULL DEFAULT 'sg-webphone.tcnp3.com',
  audience                         TEXT DEFAULT 'https://api.bom.tcn.com/',
  default_country_code             TEXT NOT NULL DEFAULT '91',
  country_sid                      TEXT NOT NULL DEFAULT '10',
  redirect_uri                     TEXT,
  is_default                       BOOLEAN NOT NULL DEFAULT true,
  status                           TEXT NOT NULL DEFAULT 'active'
                                   CHECK (status IN ('draft', 'ready', 'active', 'suspended')),
  activated_at                     TIMESTAMPTZ,
  activated_by                     UUID,
  created_at                       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tenant_call_accounts_tenant ON public.tenant_call_accounts (tenant_id, is_default);

-- 2. Add account_id and series to caller lines
ALTER TABLE public.tenant_call_lines ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.tenant_call_accounts(account_id) ON DELETE CASCADE;
ALTER TABLE public.tenant_call_lines ADD COLUMN IF NOT EXISTS series TEXT NOT NULL DEFAULT 'Standard';
CREATE INDEX IF NOT EXISTS idx_tenant_call_lines_account ON public.tenant_call_lines (account_id);

-- 3. Migrate existing tenant_call_configs into tenant_call_accounts
INSERT INTO public.tenant_call_accounts (
  account_id, tenant_id, name, client_id, client_secret_encrypted,
  auth_url, token_url, api_base_url, sip_domain, audience,
  default_country_code, country_sid, redirect_uri, is_default, status,
  activated_at, activated_by, created_at, updated_at
)
SELECT
  gen_random_uuid(), c.tenant_id, 'Default', c.client_id, c.client_secret_encrypted,
  COALESCE(NULLIF(c.auth_url, 'https://auth.tcn.com/auth'), 'https://auth.tcn.com/authorize'),
  COALESCE(NULLIF(c.token_url, 'https://auth.tcn.com/token'), 'https://auth.tcn.com/oauth/token'),
  c.api_base_url, c.sip_domain, COALESCE(c.audience, 'https://api.bom.tcn.com/'),
  c.default_country_code, c.country_sid, c.redirect_uri, true, c.status,
  c.activated_at, c.activated_by, c.created_at, c.updated_at
FROM public.tenant_call_configs c
WHERE NOT EXISTS (
  SELECT 1 FROM public.tenant_call_accounts a WHERE a.tenant_id = c.tenant_id
);

-- Link existing lines to the newly created default account
UPDATE public.tenant_call_lines l
   SET account_id = a.account_id
  FROM public.tenant_call_accounts a
 WHERE l.tenant_id = a.tenant_id AND l.account_id IS NULL;

INSERT INTO schema_migrations (migration_name)
VALUES ('059_multi_tcn_accounts')
ON CONFLICT (migration_name) DO NOTHING;

