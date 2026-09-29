-- MASTER DATABASE MIGRATION: 003
-- Purpose: Create platform_roles and connect platform_users.role
-- Database: Unified_CRM

CREATE TABLE IF NOT EXISTS platform_roles (
    role_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    role_code VARCHAR(50) NOT NULL UNIQUE,

    role_name VARCHAR(100) NOT NULL,

    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT true,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- Updated_at trigger
CREATE TRIGGER trg_platform_roles_updated_at
    BEFORE UPDATE ON platform_roles
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();


-- Insert platform roles
INSERT INTO platform_roles (
    role_code,
    role_name,
    description
)
VALUES
(
    'super_admin',
    'Super Admin',
    'Full access to the entire CRM platform'
),
(
    'admin',
    'Admin',
    'Platform administrator'
),
(
    'manager',
    'Manager',
    'Platform manager'
),
(
    'employee',
    'Employee',
    'Platform employee'
)
ON CONFLICT (role_code) DO NOTHING;


-- Connect existing platform_users.role
-- with platform_roles.role_code
ALTER TABLE platform_users
ADD CONSTRAINT fk_platform_users_role
FOREIGN KEY (role)
REFERENCES platform_roles(role_code)
ON UPDATE CASCADE
ON DELETE RESTRICT;


-- Record migration
-- INSERT INTO schema_migrations (migration_name)
-- VALUES ('003_create_platform_roles')
-- ON CONFLICT (migration_name) DO NOTHING;