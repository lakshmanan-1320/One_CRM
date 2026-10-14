-- backend/migrations/master/020_create_platform_ticket_messages.sql
-- Conversation message thread inside each support ticket.
-- Supports public messages (between client and agent) and internal notes (staff only).

CREATE TABLE IF NOT EXISTS platform_ticket_messages (
    message_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id        UUID NOT NULL REFERENCES platform_tickets(ticket_id) ON DELETE CASCADE,
    sender_type      VARCHAR(30) NOT NULL CHECK (sender_type IN ('client_user', 'platform_user', 'system')),
    sender_id        UUID,
    sender_name      VARCHAR(160) NOT NULL,
    sender_email     VARCHAR(320),
    message          TEXT NOT NULL,
    is_internal      BOOLEAN NOT NULL DEFAULT false,
    read_at          TIMESTAMPTZ DEFAULT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent column check in case table already existed
ALTER TABLE platform_ticket_messages
    ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ DEFAULT NULL;

-- Link attachments to specific messages (NULL for original ticket submission attachments)
ALTER TABLE platform_ticket_attachments
    ADD COLUMN IF NOT EXISTS message_id UUID REFERENCES platform_ticket_messages(message_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_platform_ticket_messages_ticket
    ON platform_ticket_messages (ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_platform_ticket_messages_internal
    ON platform_ticket_messages (ticket_id, is_internal);

CREATE INDEX IF NOT EXISTS idx_platform_ticket_messages_unread
    ON platform_ticket_messages (ticket_id, sender_type, read_at)
    WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_ticket_attachments_message
    ON platform_ticket_attachments (message_id);

-- Register Migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('020_create_platform_ticket_messages')
ON CONFLICT (migration_name) DO NOTHING;
