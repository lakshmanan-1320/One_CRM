CREATE TABLE IF NOT EXISTS public.tenant_zoom_connections (
  tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  oauth_mode TEXT NOT NULL,
  zoom_user_id TEXT,
  zoom_email TEXT,
  access_token_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, oauth_mode)
);

CREATE TABLE IF NOT EXISTS public.tenant_zoom_oauth_states (
  state_hash CHAR(64) PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  oauth_mode TEXT NOT NULL,
  code_verifier_encrypted TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_zoom_oauth_states_expiry
  ON public.tenant_zoom_oauth_states (expires_at);

INSERT INTO schema_migrations (migration_name)
VALUES ('035_create_tenant_zoom_connections')
ON CONFLICT (migration_name) DO NOTHING;
