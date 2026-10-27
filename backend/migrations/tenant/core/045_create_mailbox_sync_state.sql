CREATE TABLE IF NOT EXISTS mailbox_sync_state (
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'zoho_mail', 'outlook_mail')),
  account_email TEXT NOT NULL,
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  history_id TEXT,
  PRIMARY KEY (provider, account_email)
);
