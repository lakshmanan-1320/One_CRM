-- MASTER DATABASE MIGRATION: 019
-- Purpose: Create platform_tickets, platform_ticket_activities, and platform_ticket_attachments
-- Context: Unified_CRM (Master Database only)

-- 1. Sequence & Generator for Thread-Safe Sequential Ticket Numbers (e.g. TCK-2026-00001)
CREATE SEQUENCE IF NOT EXISTS platform_ticket_number_seq START WITH 1;

CREATE OR REPLACE FUNCTION generate_ticket_number()
RETURNS VARCHAR(30) LANGUAGE plpgsql AS $$
DECLARE
    next_val BIGINT;
    cur_year VARCHAR(4);
BEGIN
    next_val := nextval('platform_ticket_number_seq');
    cur_year := to_char(CURRENT_DATE, 'YYYY');
    RETURN 'TCK-' || cur_year || '-' || LPAD(next_val::TEXT, 5, '0');
END;
$$;

-- 2. Core Tickets Table
CREATE TABLE IF NOT EXISTS platform_tickets (
    ticket_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_number              VARCHAR(30) NOT NULL UNIQUE DEFAULT generate_ticket_number(),

    -- Client / Tenant Context (references tenants table in Master DB)
    tenant_id                  UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE RESTRICT,

    -- Requester Snapshot (Logical ID + snapshot, no cross-DB FK)
    requester_tenant_user_id   UUID,
    requester_name             VARCHAR(160) NOT NULL,
    requester_email            VARCHAR(320) NOT NULL,

    -- Derived Classification & Organization (Phases 1 & 3; Nullable for unclassified 'Other / Not Listed' review)
    department_id              UUID REFERENCES platform_departments(department_id) ON DELETE SET NULL,
    category_id                UUID REFERENCES platform_ticket_categories(category_id) ON DELETE SET NULL,
    sub_category_id            UUID REFERENCES platform_ticket_categories(category_id) ON DELETE SET NULL,

    -- Ticket Content
    subject                    VARCHAR(255) NOT NULL,
    description                TEXT NOT NULL,
    priority                   VARCHAR(20) DEFAULT NULL
                                   CHECK (priority IS NULL OR priority IN ('low', 'medium', 'high', 'urgent')),
    status                     VARCHAR(30) NOT NULL DEFAULT 'OPEN'
                                   CHECK (status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT', 'RESOLVED', 'CLOSED')),
    needs_triage               BOOLEAN NOT NULL DEFAULT false,

    -- Assignment Placeholder (Phase 5 will implement assignment)
    assigned_to                UUID REFERENCES platform_users(platform_user_id) ON DELETE SET NULL DEFAULT NULL,
    assigned_at                TIMESTAMPTZ DEFAULT NULL,

    -- Resolution Metadata
    resolved_at                TIMESTAMPTZ DEFAULT NULL,
    closed_at                  TIMESTAMPTZ DEFAULT NULL,
    resolution_notes           TEXT DEFAULT NULL,

    -- Timestamps
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger for auto-updating updated_at on platform_tickets
CREATE TRIGGER trg_platform_tickets_updated_at
    BEFORE UPDATE ON platform_tickets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Ticket Activity / Timeline Table
CREATE TABLE IF NOT EXISTS platform_ticket_activities (
    activity_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id                  UUID NOT NULL REFERENCES platform_tickets(ticket_id) ON DELETE CASCADE,
    actor_type                 VARCHAR(30) NOT NULL DEFAULT 'client_user'
                                   CHECK (actor_type IN ('platform_user', 'client_user', 'system')),
    actor_id                   UUID,
    actor_name                 VARCHAR(160),
    activity_type              VARCHAR(60) NOT NULL, -- 'TICKET_CREATED'
    details                    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Ticket Attachments Table
CREATE TABLE IF NOT EXISTS platform_ticket_attachments (
    attachment_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id                  UUID NOT NULL REFERENCES platform_tickets(ticket_id) ON DELETE CASCADE,
    file_name                  VARCHAR(255) NOT NULL,
    file_size                  INTEGER NOT NULL,
    file_type                  VARCHAR(100) NOT NULL,
    storage_path               VARCHAR(500) NOT NULL,
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Performance Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_tickets_number
    ON platform_tickets (ticket_number);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_tenant
    ON platform_tickets (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_dept_status
    ON platform_tickets (department_id, status);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_cat_id
    ON platform_tickets (category_id);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_sub_cat_id
    ON platform_tickets (sub_category_id);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_status
    ON platform_tickets (status);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_needs_triage
    ON platform_tickets (needs_triage);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_assigned_to
    ON platform_tickets (assigned_to);

CREATE INDEX IF NOT EXISTS idx_platform_tickets_active_workload
    ON platform_tickets (assigned_to, department_id, status)
    WHERE assigned_to IS NOT NULL AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT');

CREATE INDEX IF NOT EXISTS idx_platform_tickets_created_at
    ON platform_tickets (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ticket_activities_ticket
    ON platform_ticket_activities (ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ticket_attachments_ticket
    ON platform_ticket_attachments (ticket_id);

-- 6. Register Migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('019_create_platform_tickets')
ON CONFLICT (migration_name) DO NOTHING;
