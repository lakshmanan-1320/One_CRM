-- MASTER MIGRATION: 056
-- Domain: Calling (TCN). One TCN account per company, configured by the Super Admin;
--         each caller connects their own TCN agent login.
-- Tables: tenant_call_configs, tenant_call_lines, tenant_call_agents,
--         call_oauth_states, call_agent_sessions
-- Catalogue: communication -> comm_calling -> comm_calling_tcn

-- 1. Catalogue
INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
SELECT gen_random_uuid(), 'Calling', 'comm_calling', 'Browser calling to leads through a phone provider',
       'core', 'COMMON', false, true, c.id, 7, '{"industries":["all"]}'::jsonb
  FROM public.module_definitions c
 WHERE c.code = 'communication'
ON CONFLICT (code) DO UPDATE SET active = true, parent_id = EXCLUDED.parent_id, updated_at = NOW();

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
SELECT gen_random_uuid(), 'TCN', 'comm_calling_tcn', 'TCN / Cleartouch calling provider',
       'core', 'COMMON', false, true, c.id, 1, '{"industries":["all"]}'::jsonb
  FROM public.module_definitions c
 WHERE c.code = 'comm_calling'
ON CONFLICT (code) DO UPDATE SET active = true, parent_id = EXCLUDED.parent_id, updated_at = NOW();

-- 2. One TCN account per company
CREATE TABLE IF NOT EXISTS public.tenant_call_configs (
  tenant_id                UUID PRIMARY KEY REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  provider_key             TEXT NOT NULL DEFAULT 'tcn',
  client_id                TEXT NOT NULL,
  client_secret_encrypted  TEXT NOT NULL,
  auth_url                 TEXT NOT NULL DEFAULT 'https://auth.tcn.com/auth',
  token_url                TEXT NOT NULL DEFAULT 'https://auth.tcn.com/token',
  api_base_url             TEXT NOT NULL DEFAULT 'https://api.bom.tcn.com',
  sip_domain               TEXT NOT NULL DEFAULT 'sg-webphone.tcnp3.com',
  audience                 TEXT,
  default_country_code     TEXT NOT NULL DEFAULT '91',
  country_sid              TEXT NOT NULL DEFAULT '10',
  status                   TEXT NOT NULL DEFAULT 'draft'
                           CHECK (status IN ('draft', 'ready', 'active', 'suspended')),
  activated_at             TIMESTAMPTZ,
  activated_by             UUID,
  updated_by               UUID REFERENCES public.platform_users(platform_user_id) ON DELETE SET NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Caller lines (Caller ID + Client SID) of the company
CREATE TABLE IF NOT EXISTS public.tenant_call_lines (
  line_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  name                     TEXT NOT NULL,
  caller_id                TEXT NOT NULL,
  client_sid               TEXT NOT NULL,
  webhook_secret_encrypted TEXT,
  is_default               BOOLEAN NOT NULL DEFAULT false,
  is_active                BOOLEAN NOT NULL DEFAULT true,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tenant_call_lines_tenant ON public.tenant_call_lines (tenant_id, is_active);

-- 4. Each caller's TCN agent login, per line (TCN gives a different agentSid per line)
CREATE TABLE IF NOT EXISTS public.tenant_call_agents (
  connection_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  user_id                  UUID NOT NULL,
  line_id                  UUID NOT NULL REFERENCES public.tenant_call_lines(line_id) ON DELETE CASCADE,
  agent_sid                TEXT,
  hunt_group_sid           TEXT,
  access_token_encrypted   TEXT,
  refresh_token_encrypted  TEXT NOT NULL,
  token_expires_at         TIMESTAMPTZ,
  last_error               TEXT,
  connected_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, line_id)
);
CREATE INDEX IF NOT EXISTS idx_tenant_call_agents_tenant ON public.tenant_call_agents (tenant_id);

-- 5. OAuth "Connect my phone line" round trip
CREATE TABLE IF NOT EXISTS public.call_oauth_states (
  state_hash               CHAR(64) PRIMARY KEY,
  tenant_id                UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  user_id                  UUID NOT NULL,
  line_id                  UUID NOT NULL REFERENCES public.tenant_call_lines(line_id) ON DELETE CASCADE,
  return_origin            TEXT,
  expires_at               TIMESTAMPTZ NOT NULL
);

-- 6. The line a caller is currently online on (server-trusted for dialling)
CREATE TABLE IF NOT EXISTS public.call_agent_sessions (
  tenant_id                UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  user_id                  UUID NOT NULL,
  line_id                  UUID NOT NULL REFERENCES public.tenant_call_lines(line_id) ON DELETE CASCADE,
  voice_session_sid        TEXT NOT NULL,
  started_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, user_id)
);

INSERT INTO schema_migrations (migration_name)
VALUES ('056_create_tenant_calling')
ON CONFLICT (migration_name) DO NOTHING;
