ALTER TABLE public.meeting_provider_connections
  ADD COLUMN IF NOT EXISTS permission_issue TEXT,
  ADD COLUMN IF NOT EXISTS permission_issue_at TIMESTAMPTZ;

INSERT INTO schema_migrations (migration_name)
VALUES ('037_add_meeting_provider_permission_issues')
ON CONFLICT (migration_name) DO NOTHING;
