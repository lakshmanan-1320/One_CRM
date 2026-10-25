CREATE TABLE IF NOT EXISTS public.meeting_provider_app_configs (
  provider TEXT PRIMARY KEY CHECK (provider IN ('google_meet', 'zoho_meeting', 'microsoft_teams')),
  client_id TEXT NOT NULL,
  client_secret_encrypted TEXT NOT NULL,
  updated_by UUID REFERENCES public.platform_users(platform_user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.meeting_provider_connections (
  provider TEXT NOT NULL CHECK (provider IN ('google_meet', 'zoho_meeting', 'microsoft_teams')),
  tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  account_id TEXT,
  account_email TEXT,
  api_domain TEXT,
  access_token_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider, tenant_id)
);

CREATE TABLE IF NOT EXISTS public.meeting_provider_oauth_states (
  state_hash CHAR(64) PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('google_meet', 'zoho_meeting', 'microsoft_teams')),
  tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  user_id UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meeting_provider_oauth_states_expiry
  ON public.meeting_provider_oauth_states (expires_at);

INSERT INTO schema_migrations (migration_name)
VALUES ('036_create_meeting_provider_integrations')
ON CONFLICT (migration_name) DO NOTHING;
