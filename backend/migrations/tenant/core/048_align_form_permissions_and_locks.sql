-- Migration 048: Align Form Permissions, Platform Locks, and Form Settings
-- Additive and idempotent.

-- 1. Add is_platform_locked column to field_definitions if not exists
ALTER TABLE field_definitions
    ADD COLUMN IF NOT EXISTS is_platform_locked BOOLEAN NOT NULL DEFAULT false;

-- 2. Mark fixed core fields as platform locked
UPDATE field_definitions
SET is_platform_locked = true
WHERE entity_type = 'leads' AND field_key IN ('name', 'email', 'phone');

-- 3. Seed permission: leads.manage_forms (plural)
INSERT INTO permissions (permission_code, module_name, action_name, is_system)
VALUES ('leads.manage_forms', 'leads', 'manage_forms', true)
ON CONFLICT (permission_code) DO NOTHING;

-- Grant leads.manage_forms to any role that held leads.manage_form
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT rp.role_id, p_forms.permission_id, rp.scope
FROM role_permissions rp
JOIN permissions p_form ON p_form.permission_id = rp.permission_id AND p_form.permission_code = 'leads.manage_form'
CROSS JOIN permissions p_forms
WHERE p_forms.permission_code = 'leads.manage_forms'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant leads.manage_forms to client_admin (all)
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin' AND p.permission_code = 'leads.manage_forms'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Remove migrated grants from old singular permission code
DELETE FROM role_permissions rp
USING permissions p
WHERE rp.permission_id = p.permission_id AND p.permission_code = 'leads.manage_form';

-- 4. Ensure tenant_settings has default lead_form_settings
INSERT INTO tenant_settings (setting_key, setting_value)
VALUES ('lead_form_settings', '{"active": true, "currency_code": "USD"}'::jsonb)
ON CONFLICT (setting_key) DO UPDATE
SET setting_value = tenant_settings.setting_value || '{"currency_code": "USD"}'::jsonb
WHERE NOT (tenant_settings.setting_value ? 'currency_code');

-- 5. Record migration
INSERT INTO schema_migrations (migration_name)
VALUES ('048_align_form_permissions_and_locks')
ON CONFLICT (migration_name) DO NOTHING;
