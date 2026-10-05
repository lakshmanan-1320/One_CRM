-- MASTER DATABASE MIGRATION: 018
-- Purpose: Create platform_ticket_categories table for Super Admin dynamic ticket classification (Categories & Sub-Categories)
-- Database: Unified_CRM

CREATE TABLE IF NOT EXISTS platform_ticket_categories (
    category_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id       UUID NOT NULL REFERENCES platform_departments(department_id) ON DELETE CASCADE,
    parent_category_id  UUID REFERENCES platform_ticket_categories(category_id) ON DELETE CASCADE,
    category_name       VARCHAR(100) NOT NULL,
    category_code       VARCHAR(60) NOT NULL,
    description         TEXT,
    default_priority    VARCHAR(20) NOT NULL DEFAULT 'medium' CHECK (default_priority IN ('low', 'medium', 'high', 'urgent')),
    is_active           BOOLEAN NOT NULL DEFAULT true,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (department_id, category_code)
);

-- Index for department lookup
CREATE INDEX IF NOT EXISTS idx_ticket_cat_dept_id
    ON platform_ticket_categories(department_id);

-- Index for parent-child relationship lookup
CREATE INDEX IF NOT EXISTS idx_ticket_cat_parent_id
    ON platform_ticket_categories(parent_category_id);

-- Composite index for fast filtering by department and active state
CREATE INDEX IF NOT EXISTS idx_ticket_cat_dept_active
    ON platform_ticket_categories(department_id, is_active);

-- Index for ordering
CREATE INDEX IF NOT EXISTS idx_ticket_cat_sort
    ON platform_ticket_categories(sort_order ASC, category_name ASC);

-- Auto-update updated_at timestamp trigger
CREATE TRIGGER trg_platform_ticket_categories_updated_at
    BEFORE UPDATE ON platform_ticket_categories
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Record migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('018_create_platform_ticket_categories')
ON CONFLICT (migration_name) DO NOTHING;
