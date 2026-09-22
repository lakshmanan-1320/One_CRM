-- TENANT MODULE MIGRATION: helpdesk/001
-- Module: Helpdesk & Support Ticketing
-- Tables: ticket_categories, tickets, ticket_messages, ticket_attachments, complaints
-- Context: Tenant database when "helpdesk" module is enabled

-- 1. ticket_categories
CREATE TABLE IF NOT EXISTS ticket_categories (
    category_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(150) NOT NULL UNIQUE,
    active      BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. tickets
CREATE TABLE IF NOT EXISTS tickets (
    ticket_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id         UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    category_id        UUID REFERENCES ticket_categories(category_id) ON DELETE SET NULL,
    assigned_to        UUID REFERENCES users(user_id) ON DELETE SET NULL,
    ticket_number      VARCHAR(80) NOT NULL UNIQUE,
    source_channel     VARCHAR(50) NOT NULL DEFAULT 'crm',
    external_thread_id VARCHAR(240),
    subject            VARCHAR(300) NOT NULL,
    status             VARCHAR(40) NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'in_progress', 'pending_customer', 'resolved', 'closed')),
    priority           VARCHAR(30) NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    description        TEXT,
    resolved_at        TIMESTAMPTZ,
    closed_at          TIMESTAMPTZ,
    metadata           JSONB NOT NULL DEFAULT '{}',
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tickets_contact ON tickets (contact_id);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned ON tickets (assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets (status);

CREATE TRIGGER trg_tickets_updated_at
    BEFORE UPDATE ON tickets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. ticket_messages
CREATE TABLE IF NOT EXISTS ticket_messages (
    message_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id           UUID NOT NULL REFERENCES tickets(ticket_id) ON DELETE CASCADE,
    sender_user_id      UUID REFERENCES users(user_id) ON DELETE SET NULL,
    direction           VARCHAR(30) NOT NULL,
    channel             VARCHAR(50) NOT NULL,
    sender              VARCHAR(320),
    body                TEXT,
    external_message_id VARCHAR(300),
    sent_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata            JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages (ticket_id, sent_at);

-- 4. ticket_attachments
CREATE TABLE IF NOT EXISTS ticket_attachments (
    attachment_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_message_id UUID NOT NULL REFERENCES ticket_messages(message_id) ON DELETE CASCADE,
    object_key        TEXT NOT NULL,
    original_name     VARCHAR(300),
    mime_type         VARCHAR(150),
    size_bytes        BIGINT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_attachments_msg ON ticket_attachments (ticket_message_id);

-- 5. complaints
CREATE TABLE IF NOT EXISTS complaints (
    complaint_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_profile_id UUID,
    ticket_id           UUID REFERENCES tickets(ticket_id) ON DELETE SET NULL,
    complaint_type      VARCHAR(120) NOT NULL,
    status              VARCHAR(60) NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'in_investigation', 'resolved', 'escalated', 'closed')),
    details             JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaints_ticket ON complaints (ticket_id);

CREATE TRIGGER trg_complaints_updated_at
    BEFORE UPDATE ON complaints
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO schema_migrations (migration_name) VALUES ('helpdesk/001_helpdesk_module')
    ON CONFLICT (migration_name) DO NOTHING;
