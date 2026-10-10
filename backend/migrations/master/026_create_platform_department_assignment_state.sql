-- MASTER DATABASE MIGRATION: 026
-- Purpose: Create platform_department_assignment_state for transactional Round Robin cursor
--          and add escalation_reason to platform_tickets for Super Admin concern routing
-- Context: Unified_CRM (Master Database only)

-- 1. Department-level persistent Round Robin Cursor Table
CREATE TABLE IF NOT EXISTS platform_department_assignment_state (
    department_id             UUID PRIMARY KEY REFERENCES platform_departments(department_id) ON DELETE CASCADE,
    last_assigned_member_id   UUID REFERENCES platform_department_members(department_member_id) ON DELETE SET NULL,
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Add escalation_reason column to platform_tickets for Super Admin concern queue routing
ALTER TABLE platform_tickets
ADD COLUMN IF NOT EXISTS escalation_reason VARCHAR(60) DEFAULT NULL;

-- 3. Dedicated Indexes for high performance
CREATE INDEX IF NOT EXISTS idx_platform_tickets_escalation
ON platform_tickets (escalation_reason)
WHERE escalation_reason IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pdm_assignment_ring
ON platform_department_members (department_id, is_active, is_eligible_for_assignment, created_at, department_member_id);

COMMENT ON TABLE platform_department_assignment_state IS 
'Maintains the transactionally locked Round Robin rotation cursor for each department.';

COMMENT ON COLUMN platform_department_assignment_state.last_assigned_member_id IS
'ID of the department member who was most recently assigned a ticket automatically via Round Robin.';

COMMENT ON COLUMN platform_tickets.escalation_reason IS 
'Stores the reason why a ticket was routed to the Super Admin Concern Queue (e.g. ALL_AGENTS_AT_MAX_WORKLOAD, NO_ON_DUTY_MEMBER, NO_ELIGIBLE_MEMBER).';
