-- MASTER DATABASE MIGRATION: 008
-- Purpose: Link platform permissions to the platform module catalog.
-- Database: Unified_CRM

ALTER TABLE platform_permissions
    DROP CONSTRAINT IF EXISTS platform_permissions_module_id_fkey;

ALTER TABLE platform_permissions
    ADD CONSTRAINT fk_platform_permissions_module
    FOREIGN KEY (module_id)
    REFERENCES platform_modules(module_id)
    ON DELETE CASCADE;