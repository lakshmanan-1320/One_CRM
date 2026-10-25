ALTER TABLE platform_zoom_app_config
  ADD COLUMN IF NOT EXISTS pkce_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE platform_zoom_app_config
  ALTER COLUMN client_secret_encrypted DROP NOT NULL;

ALTER TABLE platform_zoom_oauth_states
  ADD COLUMN IF NOT EXISTS code_verifier_encrypted TEXT;

INSERT INTO schema_migrations (migration_name)
VALUES ('031_add_zoom_pkce_loopback')
ON CONFLICT (migration_name) DO NOTHING;
