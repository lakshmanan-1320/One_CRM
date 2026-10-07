-- backend/migrations/master/021_create_platform_notifications.sql
-- In-app notifications & alerts for Ticket Management.
-- Supports Platform Users (Super Admin, Support Agents) and Tenant Users (Client Admins/Requesters).
-- Enforces strict recipient and tenant isolation via CHECK constraints.

CREATE TABLE IF NOT EXISTS platform_notifications (
    notification_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Recipient routing & Tenant isolation
    recipient_type     VARCHAR(20) NOT NULL CHECK (recipient_type IN ('platform_user', 'tenant_user')),
    recipient_id       UUID NOT NULL,
    tenant_id          UUID REFERENCES tenants(tenant_id) ON DELETE CASCADE,

    -- Ticket Context
    ticket_id          UUID NOT NULL REFERENCES platform_tickets(ticket_id) ON DELETE CASCADE,
    ticket_number      VARCHAR(30) NOT NULL,

    -- Notification Payload
    notification_type  VARCHAR(50) NOT NULL,
    title              VARCHAR(255) NOT NULL,
    message            TEXT NOT NULL,
    metadata           JSONB DEFAULT '{}'::jsonb,

    -- Read State & Timestamps
    is_read            BOOLEAN NOT NULL DEFAULT false,
    read_at            TIMESTAMPTZ DEFAULT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Strict DB-level Tenant Isolation Constraint
    CONSTRAINT chk_notification_tenant_isolation CHECK (
        (recipient_type = 'platform_user' AND tenant_id IS NULL)
        OR
        (recipient_type = 'tenant_user' AND tenant_id IS NOT NULL)
    )
);

-- Performance Indexes for fast user unread queries
CREATE INDEX IF NOT EXISTS idx_platform_notifications_user_unread
    ON platform_notifications (recipient_type, recipient_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_notifications_tenant
    ON platform_notifications (tenant_id, recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_notifications_ticket
    ON platform_notifications (ticket_id);

-- Register Migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('021_create_platform_notifications')
ON CONFLICT (migration_name) DO NOTHING;
