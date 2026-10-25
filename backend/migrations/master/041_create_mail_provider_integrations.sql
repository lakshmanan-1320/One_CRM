CREATE TABLE IF NOT EXISTS public.mail_provider_app_configs (
  provider TEXT PRIMARY KEY CHECK (provider IN ('gmail', 'zoho_mail', 'outlook_mail')),
  client_id TEXT NOT NULL,
  client_secret_encrypted TEXT NOT NULL,
  updated_by UUID REFERENCES public.platform_users(platform_user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.mail_provider_oauth_states (
  state_hash CHAR(64) PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'zoho_mail', 'outlook_mail')),
  tenant_id UUID REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS public.mail_provider_connections (
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'zoho_mail', 'outlook_mail')),
  tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  email TEXT,
  access_token_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider, tenant_id)
);
INSERT INTO public.module_definitions (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
SELECT gen_random_uuid(),'Mail','comm_mail','Gmail, Zoho Mail and Outlook Mail integrations','core','COMMON',false,true,c.id,6,'{"industries":["all"]}'::jsonb
FROM public.module_definitions c WHERE c.code='communication'
ON CONFLICT(code) DO UPDATE SET active=true,parent_id=EXCLUDED.parent_id,updated_at=NOW();
UPDATE public.module_definitions child SET parent_id=mail.id FROM public.module_definitions mail WHERE mail.code='comm_mail' AND child.code IN ('comm_mail_gmail','comm_mail_zoho','comm_mail_outlook');
INSERT INTO public.module_definitions (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
SELECT gen_random_uuid(),p.name,p.code,p.description,'core','COMMON',false,true,m.id,p.sort_order,'{"industries":["all"]}'::jsonb
FROM public.module_definitions m CROSS JOIN (VALUES
 ('Gmail','comm_mail_gmail','Gmail OAuth integration',1),
 ('Zoho Mail','comm_mail_zoho','Zoho Mail OAuth integration',2),
 ('Outlook Mail','comm_mail_outlook','Outlook Mail OAuth integration',3)
) p(name,code,description,sort_order) WHERE m.code='comm_mail'
ON CONFLICT(code) DO UPDATE SET active=true,parent_id=EXCLUDED.parent_id,sort_order=EXCLUDED.sort_order,updated_at=NOW();
INSERT INTO schema_migrations(migration_name) VALUES ('041_create_mail_provider_integrations') ON CONFLICT DO NOTHING;
