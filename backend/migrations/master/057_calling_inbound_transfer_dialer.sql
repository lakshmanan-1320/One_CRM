-- MASTER MIGRATION: 057
-- Domain: Calling (TCN) - incoming calls, call results & recordings,
--         call-back routing, auto dialer (Lead Drip).

-- Auto dialer (TCN back-office "Lead Drip"); uses its own long-lived token.
ALTER TABLE public.tenant_call_configs ADD COLUMN IF NOT EXISTS lead_drip_token_encrypted TEXT;
ALTER TABLE public.tenant_call_configs ADD COLUMN IF NOT EXISTS backoffice_url TEXT NOT NULL DEFAULT 'https://sg.tcnp3.com/backoffice';
ALTER TABLE public.tenant_call_configs ADD COLUMN IF NOT EXISTS import_template_number TEXT;
ALTER TABLE public.tenant_call_configs ADD COLUMN IF NOT EXISTS schedule_template_number TEXT;
ALTER TABLE public.tenant_call_configs ADD COLUMN IF NOT EXISTS lead_drip_country TEXT;
ALTER TABLE public.tenant_call_configs ADD COLUMN IF NOT EXISTS lead_drip_columns TEXT NOT NULL DEFAULT 'Phone Number,Customer Name,Lead Code';

-- TCN routes call-backs to an agent by extension number.
ALTER TABLE public.tenant_call_agents ADD COLUMN IF NOT EXISTS extension_number TEXT;
CREATE INDEX IF NOT EXISTS idx_tenant_call_agents_agent_sid ON public.tenant_call_agents (agent_sid);

-- Recording downloads (same queue pattern as sms_outbox).
CREATE TABLE IF NOT EXISTS public.call_recording_jobs (
  job_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
  call_id         UUID NOT NULL,
  url             TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'WORKING', 'DONE', 'FAILED')),
  attempts        INT NOT NULL DEFAULT 0,
  max_attempts    INT NOT NULL DEFAULT 5,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until    TIMESTAMPTZ,
  last_error      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, call_id)
);
CREATE INDEX IF NOT EXISTS idx_call_recording_jobs_due ON public.call_recording_jobs (status, next_attempt_at);

INSERT INTO schema_migrations (migration_name)
VALUES ('057_calling_inbound_transfer_dialer')
ON CONFLICT (migration_name) DO NOTHING;
