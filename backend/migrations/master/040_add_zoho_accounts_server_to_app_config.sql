ALTER TABLE public.meeting_provider_app_configs
  ADD COLUMN IF NOT EXISTS accounts_server TEXT;

INSERT INTO schema_migrations (migration_name)
VALUES ('040_add_zoho_accounts_server_to_app_config')
ON CONFLICT (migration_name) DO NOTHING;
