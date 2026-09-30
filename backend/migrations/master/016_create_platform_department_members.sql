-- MASTER DATABASE MIGRATION: 016
-- Purpose: Create platform_department_members table for Super Admin department member and workload capacity management
-- Database: Unified_CRM

CREATE TABLE IF NOT EXISTS platform_department_members (
    department_member_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id              UUID NOT NULL REFERENCES platform_departments(department_id) ON DELETE CASCADE,
    platform_user_id           UUID NOT NULL REFERENCES platform_users(platform_user_id) ON DELETE CASCADE,
    is_active                  BOOLEAN NOT NULL DEFAULT true,
    is_eligible_for_assignment BOOLEAN NOT NULL DEFAULT true,
    max_workload               INTEGER NOT NULL DEFAULT 5 CHECK (max_workload >= 1 AND max_workload <= 100),
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (department_id, platform_user_id)
);

-- Index for listing members by department
CREATE INDEX IF NOT EXISTS idx_dept_members_dept_id
    ON platform_department_members(department_id);

-- Index for finding all departments a platform user belongs to
CREATE INDEX IF NOT EXISTS idx_dept_members_user_id
    ON platform_department_members(platform_user_id);

-- Composite index for future assignment-engine eligibility queries
CREATE INDEX IF NOT EXISTS idx_dept_members_assignment_lookup
    ON platform_department_members(department_id, is_active, is_eligible_for_assignment);

-- Auto-update updated_at timestamp trigger
CREATE TRIGGER trg_platform_department_members_updated_at
    BEFORE UPDATE ON platform_department_members
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Record migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('016_create_platform_department_members')
ON CONFLICT (migration_name) DO NOTHING;
