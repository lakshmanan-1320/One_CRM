-- MASTER DATABASE MIGRATION: 002
-- Table: platform_users
-- Purpose: Add role column to platform_users

ALTER TABLE platform_users
ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'super_admin';

-- Update existing Super Admin record
UPDATE platform_users
SET role = 'super_admin'
WHERE LOWER(platform_user_email) = LOWER('admin@crmplatform.com');

-- Record migration
INSERT INTO schema_migrations (migration_name)
VALUES ('002_add_role_to_platform_users')
ON CONFLICT (migration_name) DO NOTHING;