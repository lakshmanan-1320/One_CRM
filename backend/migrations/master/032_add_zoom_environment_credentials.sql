ALTER TABLE platform_zoom_app_config
  ADD COLUMN IF NOT EXISTS local_public_client_id TEXT,
  ADD COLUMN IF NOT EXISTS production_client_id TEXT,
  ADD COLUMN IF NOT EXISTS production_client_secret_encrypted TEXT;

ALTER TABLE platform_zoom_connections
  ADD COLUMN IF NOT EXISTS oauth_mode TEXT NOT NULL DEFAULT 'public_pkce';

ALTER TABLE platform_zoom_oauth_states
  ADD COLUMN IF NOT EXISTS oauth_mode TEXT NOT NULL DEFAULT 'public_pkce';

ALTER TABLE platform_zoom_connections
  DROP CONSTRAINT IF EXISTS platform_zoom_connections_pkey;

ALTER TABLE platform_zoom_connections
  ADD CONSTRAINT platform_zoom_connections_pkey PRIMARY KEY (platform_user_id, oauth_mode);

UPDATE platform_zoom_app_config
SET local_public_client_id = CASE WHEN pkce_enabled THEN client_id ELSE local_public_client_id END,
    production_client_id = CASE WHEN NOT pkce_enabled THEN client_id ELSE production_client_id END,
    production_client_secret_encrypted = CASE WHEN NOT pkce_enabled THEN client_secret_encrypted ELSE production_client_secret_encrypted END
WHERE local_public_client_id IS NULL OR production_client_id IS NULL;

INSERT INTO schema_migrations (migration_name)
VALUES ('032_add_zoom_environment_credentials')
ON CONFLICT (migration_name) DO NOTHING;
