-- MASTER DATABASE MIGRATION: 022
-- Purpose: Fix foreign key constraints on platform_tickets to ON DELETE SET NULL as originally specified in 019
-- Context: Unified_CRM (Master Database only)

ALTER TABLE platform_tickets
    DROP CONSTRAINT IF EXISTS platform_tickets_category_id_fkey,
    ADD CONSTRAINT platform_tickets_category_id_fkey
        FOREIGN KEY (category_id) REFERENCES platform_ticket_categories(category_id) ON DELETE SET NULL;

ALTER TABLE platform_tickets
    DROP CONSTRAINT IF EXISTS platform_tickets_sub_category_id_fkey,
    ADD CONSTRAINT platform_tickets_sub_category_id_fkey
        FOREIGN KEY (sub_category_id) REFERENCES platform_ticket_categories(category_id) ON DELETE SET NULL;

ALTER TABLE platform_tickets
    DROP CONSTRAINT IF EXISTS platform_tickets_department_id_fkey,
    ADD CONSTRAINT platform_tickets_department_id_fkey
        FOREIGN KEY (department_id) REFERENCES platform_departments(department_id) ON DELETE SET NULL;

-- Register Migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('022_fix_platform_tickets_foreign_keys')
ON CONFLICT (migration_name) DO NOTHING;
