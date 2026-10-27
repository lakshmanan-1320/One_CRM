CREATE TABLE IF NOT EXISTS public.mail_provider_sync_issues (
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'zoho_mail', 'outlook_mail')),
  tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  issue_code TEXT NOT NULL,
  issue_message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider, tenant_id)
);

INSERT INTO schema_migrations (migration_name)
VALUES ('045_create_mail_provider_sync_issues')
ON CONFLICT (migration_name) DO NOTHING;
