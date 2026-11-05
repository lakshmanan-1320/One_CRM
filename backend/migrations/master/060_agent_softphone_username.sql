-- Master DB Migration: 060_agent_softphone_username.sql
-- Adds softphone_username override and ensures refresh_token_encrypted can be nullable for manually configured agents

ALTER TABLE public.tenant_call_agents
  ADD COLUMN IF NOT EXISTS softphone_username TEXT;

-- Make refresh_token_encrypted nullable if an admin configures an agent ID / extension manually before OAuth
ALTER TABLE public.tenant_call_agents
  ALTER COLUMN refresh_token_encrypted DROP NOT NULL;

