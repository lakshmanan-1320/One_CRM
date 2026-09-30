-- MASTER DATABASE MIGRATION: 015
-- Purpose: Create platform_departments table for Super Admin dynamic department configuration
-- Database: Unified_CRM

CREATE TABLE IF NOT EXISTS platform_departments (
    department_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_name VARCHAR(100) NOT NULL,
    department_code VARCHAR(60) NOT NULL UNIQUE,
    description     TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for filtering by active status
CREATE INDEX IF NOT EXISTS idx_platform_departments_is_active
    ON platform_departments (is_active);

-- Auto-update updated_at timestamp trigger
CREATE TRIGGER trg_platform_departments_updated_at
    BEFORE UPDATE ON platform_departments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Record migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('015_create_platform_departments')
ON CONFLICT (migration_name) DO NOTHING;
