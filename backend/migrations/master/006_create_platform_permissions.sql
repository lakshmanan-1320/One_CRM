-- MASTER DATABASE MIGRATION: 006
-- Purpose: Create platform permissions and assign them to platform roles.
-- Database: Unified_CRM

CREATE TABLE IF NOT EXISTS platform_permissions (
    permission_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_id       UUID NOT NULL,
    permission_code VARCHAR(160) NOT NULL UNIQUE,
    permission_name VARCHAR(160) NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_platform_permissions_module
    ON platform_permissions (module_id);

CREATE TABLE IF NOT EXISTS platform_role_permissions (
    role_id       UUID NOT NULL REFERENCES platform_roles(role_id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES platform_permissions(permission_id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_platform_role_permissions_permission
    ON platform_role_permissions (permission_id);