CREATE TABLE IF NOT EXISTS public.meeting_provider_integration_issues (
  provider TEXT NOT NULL CHECK (provider IN ('google_meet', 'zoho_meeting', 'microsoft_teams')),
  tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  issue_code TEXT NOT NULL,
  issue_message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider, tenant_id)
);

INSERT INTO schema_migrations (migration_name)
VALUES ('039_create_meeting_provider_integration_issues')
ON CONFLICT (migration_name) DO NOTHING;
