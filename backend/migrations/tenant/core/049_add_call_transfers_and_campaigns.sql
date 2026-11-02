-- TENANT CORE MIGRATION: 049
-- Domain: Calling (TCN) - call results from TCN, transfers, auto dialer campaigns
-- Context: Every dedicated tenant database

ALTER TABLE calls ADD COLUMN IF NOT EXISTS provider_status VARCHAR(80);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS recording_url   TEXT;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS ended_by        VARCHAR(20);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS campaign_id     UUID;

-- Every warm transfer attempt (to a colleague or an outside number)
CREATE TABLE IF NOT EXISTS call_transfers (
  transfer_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id        UUID REFERENCES calls(call_id) ON DELETE SET NULL,
  user_id        UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  target_type    VARCHAR(10) NOT NULL CHECK (target_type IN ('agent', 'number')),
  target_label   VARCHAR(120) NOT NULL,
  target_detail  VARCHAR(120),
  session_sid    VARCHAR(40),
  -- started | completed | cancelled | failed | ended
  status         VARCHAR(12) NOT NULL DEFAULT 'started',
  error          VARCHAR(255),
  conferenced_at TIMESTAMPTZ,
  ended_at       TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_call_transfers_user_open ON call_transfers (user_id, status, created_at DESC);

-- Leads pushed to the TCN auto dialer
CREATE TABLE IF NOT EXISTS call_campaigns (
  campaign_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_task_sid VARCHAR(40),
  name              VARCHAR(160) NOT NULL,
  lead_count        INT NOT NULL DEFAULT 0,
  created_by        UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS call_campaign_leads (
  campaign_id UUID NOT NULL REFERENCES call_campaigns(campaign_id) ON DELETE CASCADE,
  lead_id     UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
  phone       VARCHAR(20) NOT NULL,
  pushed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (campaign_id, lead_id)
);
CREATE INDEX IF NOT EXISTS idx_call_campaign_leads_lead ON call_campaign_leads (lead_id, pushed_at DESC);

INSERT INTO schema_migrations (migration_name) VALUES ('049_add_call_transfers_and_campaigns')
    ON CONFLICT (migration_name) DO NOTHING;
