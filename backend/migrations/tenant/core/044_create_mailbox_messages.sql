CREATE TABLE IF NOT EXISTS mailbox_messages (
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'zoho_mail', 'outlook_mail')),
  external_message_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  lead_id UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
  from_email TEXT NOT NULL DEFAULT '',
  to_email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '(no subject)',
  body_text TEXT NOT NULL DEFAULT '',
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_read BOOLEAN NOT NULL DEFAULT false,
  is_outbound BOOLEAN NOT NULL DEFAULT false,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  internet_message_id TEXT,
  folder_id TEXT,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider, external_message_id)
);

CREATE INDEX IF NOT EXISTS idx_mailbox_messages_lead_thread
  ON mailbox_messages (provider, lead_id, thread_id, sent_at DESC);
