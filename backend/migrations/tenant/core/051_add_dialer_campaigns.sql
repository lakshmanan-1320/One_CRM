-- TENANT CORE MIGRATION: 051
-- Domain: Auto dialer campaigns (TCN Lead Drip) - upload an Excel/CSV list or
--         pick leads, TCN dials each number, and every number's result is kept.
-- Context: Every dedicated tenant database

-- ── Campaigns: one TCN Lead Drip campaign (task_sid), reused for many uploads ──
-- active | archived | failed
ALTER TABLE call_campaigns ADD COLUMN IF NOT EXISTS status         VARCHAR(12) NOT NULL DEFAULT 'active';
ALTER TABLE call_campaigns ADD COLUMN IF NOT EXISTS description    TEXT;
ALTER TABLE call_campaigns ADD COLUMN IF NOT EXISTS last_pushed_at TIMESTAMPTZ;
ALTER TABLE call_campaigns ADD COLUMN IF NOT EXISTS updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── Uploads: one file (or one "add leads" action) added to a campaign ─────────
CREATE TABLE IF NOT EXISTS call_campaign_uploads (
  upload_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id    UUID NOT NULL REFERENCES call_campaigns(campaign_id) ON DELETE CASCADE,
  -- file = Excel/CSV upload, leads = picked on the Leads page
  source         VARCHAR(10) NOT NULL DEFAULT 'file' CHECK (source IN ('file', 'leads')),
  file_name      VARCHAR(200),
  -- draft (file read, columns not matched yet) | queued | sending | sent | failed
  status         VARCHAR(12) NOT NULL DEFAULT 'draft',
  total_rows     INT NOT NULL DEFAULT 0,
  valid_rows     INT NOT NULL DEFAULT 0,
  invalid_rows   INT NOT NULL DEFAULT 0,
  duplicate_rows INT NOT NULL DEFAULT 0,
  sent_rows      INT NOT NULL DEFAULT 0,
  leads_created  INT NOT NULL DEFAULT 0,
  -- The file's header row and rows, kept only until the columns are matched.
  headers        JSONB,
  raw_rows       JSONB,
  column_map     JSONB,
  create_leads   BOOLEAN NOT NULL DEFAULT TRUE,
  error          TEXT,
  created_by     UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_call_campaign_uploads_campaign ON call_campaign_uploads (campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_campaign_uploads_status ON call_campaign_uploads (status) WHERE status IN ('queued', 'sending');

-- ── Contacts: every number in a campaign and how its last call went ───────────
CREATE TABLE IF NOT EXISTS call_campaign_contacts (
  contact_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id    UUID NOT NULL REFERENCES call_campaigns(campaign_id) ON DELETE CASCADE,
  upload_id      UUID REFERENCES call_campaign_uploads(upload_id) ON DELETE SET NULL,
  lead_id        UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
  -- 10 local digits, as TCN dials them
  phone          VARCHAR(20) NOT NULL,
  name           VARCHAR(160),
  -- The row as sent to TCN: { "<template column>": "<value>" }
  row_data       JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- queued | sent | connected | no_answer | busy | failed | invalid | blocked | not_sent
  status         VARCHAR(12) NOT NULL DEFAULT 'queued',
  attempts       INT NOT NULL DEFAULT 0,
  last_call_id   UUID REFERENCES calls(call_id) ON DELETE SET NULL,
  last_result    VARCHAR(160),
  last_called_at TIMESTAMPTZ,
  error          TEXT,
  sent_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_call_campaign_contacts_status ON call_campaign_contacts (campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_call_campaign_contacts_phone ON call_campaign_contacts (phone, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_campaign_contacts_upload ON call_campaign_contacts (upload_id, status);
CREATE INDEX IF NOT EXISTS idx_call_campaign_contacts_lead ON call_campaign_contacts (lead_id, sent_at DESC);

-- Leads already pushed with the earlier "Auto Dialer" button.
INSERT INTO call_campaign_contacts (campaign_id, lead_id, phone, name, status, sent_at, created_at)
SELECT ccl.campaign_id, ccl.lead_id, RIGHT(regexp_replace(ccl.phone, '\D', '', 'g'), 10), l.name, 'sent', ccl.pushed_at, ccl.pushed_at
  FROM call_campaign_leads ccl
  LEFT JOIN leads l ON l.lead_id = ccl.lead_id
ON CONFLICT (campaign_id, phone) DO NOTHING;

-- ── Menu: Communication -> Auto Dialer ────────────────────────────────────────
-- view   = see campaigns and results
-- create = create campaigns, upload lists, add leads
INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active) VALUES
  ('communication', 'Communication', '/module/sms', 'communication', 40, true)
ON CONFLICT (menu_key) DO UPDATE SET is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('communication', 'auto_dialer', 'Auto Dialer', '/module/auto-dialer', 2, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  is_active = true;

INSERT INTO schema_migrations (migration_name) VALUES ('051_add_dialer_campaigns')
    ON CONFLICT (migration_name) DO NOTHING;
