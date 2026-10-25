ALTER TABLE public.meeting_provider_oauth_states
  ADD COLUMN IF NOT EXISTS return_origin TEXT;

INSERT INTO schema_migrations (migration_name)
VALUES ('042_add_tenant_origin_to_meeting_oauth_states')
ON CONFLICT (migration_name) DO NOTHING;
