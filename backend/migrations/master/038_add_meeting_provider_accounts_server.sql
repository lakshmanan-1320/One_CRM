ALTER TABLE public.meeting_provider_connections
  ADD COLUMN IF NOT EXISTS accounts_server TEXT;

INSERT INTO schema_migrations (migration_name)
VALUES ('038_add_meeting_provider_accounts_server')
ON CONFLICT (migration_name) DO NOTHING;
