-- Migration 045: Add Extended Leads Management Permissions
-- Additive and idempotent: adds permissions for import, source management, rule management, and edit alias
-- Grants to client_admin and manager so existing behavior is preserved without hard-coded role checks

INSERT INTO permissions (permission_code, module_name, action_name, is_system)
VALUES
    ('leads.import', 'leads', 'import', true),
    ('leads.manage_sources', 'leads', 'manage_sources', true),
    ('leads.manage_rules', 'leads', 'manage_rules', true),
    ('leads.edit', 'leads', 'edit', true)
ON CONFLICT (permission_code) DO NOTHING;

-- Grant leads.edit to all roles matching their leads.update scope
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT rp.role_id, p_edit.permission_id, rp.scope
FROM role_permissions rp
JOIN permissions p_up ON p_up.permission_id = rp.permission_id AND p_up.permission_code = 'leads.update'
CROSS JOIN permissions p_edit
WHERE p_edit.permission_code = 'leads.edit'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant leads.import to client_admin (all) and manager (team)
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin' AND p.permission_code = 'leads.import'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'team'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'manager' AND p.permission_code = 'leads.import'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant leads.manage_sources to client_admin (all) and manager (team)
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin' AND p.permission_code = 'leads.manage_sources'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'team'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'manager' AND p.permission_code = 'leads.manage_sources'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant leads.manage_rules to client_admin (all)
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin' AND p.permission_code = 'leads.manage_rules'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO schema_migrations (migration_name)
VALUES ('045_add_lead_management_permissions')
ON CONFLICT (migration_name) DO NOTHING;
