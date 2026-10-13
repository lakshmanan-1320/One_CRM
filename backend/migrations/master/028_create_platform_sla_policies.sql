-- =============================================================================
-- Migration: 028_create_platform_sla_policies.sql
-- Description: Creates dynamic, configurable SLA policies table in Master DB
--              and adds SLA deadline tracking fields to platform_tickets.
-- =============================================================================

-- 1. Create platform_sla_policies table
CREATE TABLE IF NOT EXISTS platform_sla_policies (
    policy_id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    priority                    VARCHAR(20) NOT NULL UNIQUE CHECK (priority IN ('urgent', 'high', 'medium', 'low')),
    first_response_time_minutes INTEGER NOT NULL CHECK (first_response_time_minutes > 0),
    resolution_time_minutes     INTEGER NOT NULL CHECK (resolution_time_minutes > 0),
    manager_grace_time_minutes  INTEGER NOT NULL CHECK (manager_grace_time_minutes > 0),
    use_business_hours          BOOLEAN NOT NULL DEFAULT true,
    is_active                   BOOLEAN NOT NULL DEFAULT true,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger for automatic updated_at timestamp
DROP TRIGGER IF EXISTS trg_platform_sla_policies_updated_at ON platform_sla_policies;
CREATE TRIGGER trg_platform_sla_policies_updated_at
    BEFORE UPDATE ON platform_sla_policies
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Seed Default SLA Policies (Enterprise Standards)
--    Urgent: First Response 30 mins, Resolution 2 hours (120 mins), Manager Grace 1 hour (60 mins)
--    High:   First Response 1 hour (60 mins), Resolution 4 hours (240 mins), Manager Grace 2 hours (120 mins)
--    Medium: First Response 4 hours (240 mins), Resolution 24 hours (1440 mins), Manager Grace 6 hours (360 mins)
--    Low:    First Response 8 hours (480 mins), Resolution 48 hours (2880 mins), Manager Grace 12 hours (720 mins)
INSERT INTO platform_sla_policies (
    priority,
    first_response_time_minutes,
    resolution_time_minutes,
    manager_grace_time_minutes,
    use_business_hours,
    is_active
) VALUES
    ('urgent', 30,   120,  60,  true, true),
    ('high',   60,   240,  120, true, true),
    ('medium', 240,  1440, 360, true, true),
    ('low',    480,  2880, 720, true, true)
ON CONFLICT (priority) DO UPDATE SET
    first_response_time_minutes = EXCLUDED.first_response_time_minutes,
    resolution_time_minutes     = EXCLUDED.resolution_time_minutes,
    manager_grace_time_minutes  = EXCLUDED.manager_grace_time_minutes,
    use_business_hours          = EXCLUDED.use_business_hours,
    is_active                   = EXCLUDED.is_active,
    updated_at                  = NOW();

-- 3. Extend platform_tickets with SLA Deadline and Escalation Columns
ALTER TABLE platform_tickets
    ADD COLUMN IF NOT EXISTS first_response_due_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS first_responded_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS first_response_sla_status VARCHAR(30) NOT NULL DEFAULT 'ON_TRACK'
        CHECK (first_response_sla_status IN ('ON_TRACK', 'AT_RISK', 'BREACHED', 'FULFILLED', 'PAUSED')),
    ADD COLUMN IF NOT EXISTS resolution_due_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS resolution_sla_status VARCHAR(30) NOT NULL DEFAULT 'ON_TRACK'
        CHECK (resolution_sla_status IN ('ON_TRACK', 'AT_RISK', 'BREACHED', 'FULFILLED', 'PAUSED')),
    ADD COLUMN IF NOT EXISTS escalation_level INTEGER NOT NULL DEFAULT 0
        CHECK (escalation_level IN (0, 1, 2)),
    ADD COLUMN IF NOT EXISTS escalated_to_manager_id UUID REFERENCES platform_users(platform_user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS manager_escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS manager_response_due_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS super_admin_escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS sla_paused_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS total_paused_seconds INTEGER NOT NULL DEFAULT 0;

-- 4. Index for High-Performance SLA Queries and Background Evaluation
CREATE INDEX IF NOT EXISTS idx_platform_tickets_sla_eval ON platform_tickets (
    status,
    first_response_sla_status,
    resolution_sla_status
) WHERE status NOT IN ('RESOLVED', 'CLOSED');
