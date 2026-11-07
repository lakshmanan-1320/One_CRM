-- Migration 049: Cleanup Legacy Form Permission
-- Additive & idempotent: removes obsolete singular permission leads.manage_form in favor of leads.manage_forms.

-- 1. Ensure any role_permissions referencing leads.manage_form are removed
DELETE FROM role_permissions rp
USING permissions p
WHERE rp.permission_id = p.permission_id
  AND p.permission_code = 'leads.manage_form';

-- 2. Remove the obsolete leads.manage_form permission definition
DELETE FROM permissions
WHERE permission_code = 'leads.manage_form';

-- 3. Record migration
INSERT INTO schema_migrations (migration_name)
VALUES ('049_cleanup_legacy_form_permission')
ON CONFLICT (migration_name) DO NOTHING;
