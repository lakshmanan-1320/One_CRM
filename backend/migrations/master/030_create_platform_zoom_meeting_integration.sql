CREATE TABLE IF NOT EXISTS platform_zoom_app_config (
  config_key VARCHAR(40) PRIMARY KEY DEFAULT 'default' CHECK (config_key = 'default'),
  client_id TEXT NOT NULL,
  client_secret_encrypted TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  updated_by UUID REFERENCES platform_users(platform_user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_zoom_connections (
  platform_user_id UUID PRIMARY KEY REFERENCES platform_users(platform_user_id) ON DELETE CASCADE,
  zoom_user_id TEXT,
  zoom_email TEXT,
  access_token_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_zoom_oauth_states (
  state_hash CHAR(64) PRIMARY KEY,
  platform_user_id UUID NOT NULL REFERENCES platform_users(platform_user_id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_zoom_oauth_states_expiry
  ON platform_zoom_oauth_states (expires_at);

INSERT INTO schema_migrations (migration_name)
VALUES ('030_create_platform_zoom_meeting_integration')
ON CONFLICT (migration_name) DO NOTHING;
