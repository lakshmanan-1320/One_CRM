-- Master DB Migration: 061_softphone_connected_at_nullable.sql
-- Allow connected_at to be nullable so un-connected softphone lines can be configured without DB constraint violation

ALTER TABLE public.tenant_call_agents
  ALTER COLUMN connected_at DROP NOT NULL;

ALTER TABLE public.tenant_call_agents
  ALTER COLUMN connected_at SET DEFAULT NOW();

