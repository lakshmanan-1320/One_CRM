ALTER TABLE public.mail_provider_app_configs
  ADD COLUMN IF NOT EXISTS accounts_server TEXT;

INSERT INTO schema_migrations (migration_name)
VALUES ('044_add_zoho_mail_accounts_server')
ON CONFLICT (migration_name) DO NOTHING;
