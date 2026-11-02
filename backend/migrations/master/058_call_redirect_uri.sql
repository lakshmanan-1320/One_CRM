-- MASTER MIGRATION: 058
-- Domain: Calling (TCN) - the sign-in return address registered with TCN, per company.
-- Blank = this app's own callback (or TCN_REDIRECT_URI from the server .env).

ALTER TABLE public.tenant_call_configs ADD COLUMN IF NOT EXISTS redirect_uri TEXT;

INSERT INTO schema_migrations (migration_name)
VALUES ('058_call_redirect_uri')
ON CONFLICT (migration_name) DO NOTHING;
