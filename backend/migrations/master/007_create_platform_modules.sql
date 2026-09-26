-- MASTER DATABASE MIGRATION: 007
-- Purpose: Create the platform-level module catalog.
-- Database: Unified_CRM

CREATE TABLE IF NOT EXISTS platform_modules (
    module_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_code VARCHAR(100) NOT NULL UNIQUE,
    module_name VARCHAR(150) NOT NULL,
    description TEXT,
    is_active   BOOLEAN NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_platform_modules_active
    ON platform_modules (is_active);