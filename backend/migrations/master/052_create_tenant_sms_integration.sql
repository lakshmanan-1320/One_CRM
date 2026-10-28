-- MASTER MIGRATION: 052
-- Domain: SMS integration (one SMS account per tenant, configured by Super Admin)
-- Tables: tenant_sms_configs, tenant_sms_templates, sms_outbox
-- Catalogue: comm_sms (exists) -> comm_sms_msg91 (provider entitlement)

-- 1. Provider entitlement under the existing SMS module
UPDATE public.module_definitions
   SET active = true, updated_at = NOW()
 WHERE code = 'comm_sms';

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
SELECT gen_random_uuid(), 'MSG91', 'comm_sms_msg91', 'MSG91 SMS provider integration',
       'core', 'COMMON', false, true, sms.id, 1, '{"industries":["all"]}'::jsonb
  FROM public.module_definitions AS sms
 WHERE sms.code = 'comm_sms'
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  active = true,
  parent_id = EXCLUDED.parent_id,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- 2. One SMS account per tenant (tenant_id is the primary key)
CREATE TABLE IF NOT EXISTS public.tenant_sms_configs (
  tenant_id              UUID PRIMARY KEY REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  provider_key           TEXT NOT NULL DEFAULT 'msg91',
  credentials_encrypted  TEXT NOT NULL,
  sender_id              TEXT NOT NULL,
  dlt_entity_id          TEXT,
  default_country_code   TEXT NOT NULL DEFAULT '91',
  status                 TEXT NOT NULL DEFAULT 'draft'
                         CHECK (status IN ('draft', 'validated', 'active', 'suspended', 'error')),
  last_validated_at      TIMESTAMPTZ,
  last_error             TEXT,
  activated_at           TIMESTAMPTZ,
  activated_by           UUID,
  updated_by             UUID REFERENCES public.platform_users(platform_user_id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Approved message templates per tenant
CREATE TABLE IF NOT EXISTS public.tenant_sms_templates (
  template_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  provider_template_id   TEXT NOT NULL,
  dlt_template_id        TEXT,
  name                   TEXT NOT NULL,
  body                   TEXT NOT NULL DEFAULT '',
  -- [{ "key": "VAR1", "label": "Customer name", "mapTo": "lead.name" }]
  variables              JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active              BOOLEAN NOT NULL DEFAULT true,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, provider_template_id)
);
CREATE INDEX IF NOT EXISTS idx_tenant_sms_templates_tenant
  ON public.tenant_sms_templates (tenant_id, is_active);

-- 4. Delivery queue (same state machine as platform_email_outbox)
--    PENDING -> SENDING -> SENT | PENDING (retry) | FAILED
CREATE TABLE IF NOT EXISTS public.sms_outbox (
  sms_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  message_id             UUID NOT NULL,
  payload                JSONB NOT NULL DEFAULT '{}'::jsonb,
  status                 TEXT NOT NULL DEFAULT 'PENDING'
                         CHECK (status IN ('PENDING', 'SENDING', 'SENT', 'FAILED')),
  attempts               INT NOT NULL DEFAULT 0,
  max_attempts           INT NOT NULL DEFAULT 3,
  next_attempt_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_by              TEXT,
  locked_until           TIMESTAMPTZ,
  last_error             TEXT,
  provider_request_id    TEXT,
  sent_at                TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sms_outbox_due
  ON public.sms_outbox (status, next_attempt_at);
-- Status sync looks up recently sent rows per tenant.
CREATE INDEX IF NOT EXISTS idx_sms_outbox_tenant_sent
  ON public.sms_outbox (tenant_id, sent_at) WHERE status = 'SENT';

INSERT INTO schema_migrations (migration_name)
VALUES ('052_create_tenant_sms_integration')
ON CONFLICT (migration_name) DO NOTHING;
