-- Keep the operational roles table, but remove the separate catalog and
-- hierarchy storage. Preserve users by moving nonstandard role assignments
-- to Employee before deleting the old role rows.

DROP TRIGGER IF EXISTS trg_roles_sync_catalog ON roles;
DROP FUNCTION IF EXISTS sync_role_catalog();
DROP TABLE IF EXISTS role_catalog;
DROP TABLE IF EXISTS tenant_hierarchy;
DROP TABLE IF EXISTS hierarchy_templates;

-- Ensure the three standard roles exist before remapping references.
INSERT INTO roles (role_name, role_code, parent_role_id, hierarchy_level, is_system, is_client_admin)
VALUES ('Admin', 'client_admin', NULL, 1, true, true)
ON CONFLICT (role_code) DO UPDATE
SET role_name = 'Admin', hierarchy_level = 1, is_system = true, is_client_admin = true;

INSERT INTO roles (role_name, role_code, parent_role_id, hierarchy_level, is_system, is_client_admin)
SELECT 'Manager', 'manager', admin.role_id, 2, true, false
FROM roles AS admin
WHERE admin.role_code = 'client_admin'
ON CONFLICT (role_code) DO UPDATE
SET role_name = 'Manager', hierarchy_level = 2, is_system = true, is_client_admin = false;

INSERT INTO roles (role_name, role_code, parent_role_id, hierarchy_level, is_system, is_client_admin)
SELECT 'Employee', 'employee', manager.role_id, 3, true, false
FROM roles AS manager
WHERE manager.role_code = 'manager'
ON CONFLICT (role_code) DO UPDATE
SET role_name = 'Employee', hierarchy_level = 3, is_system = true, is_client_admin = false;

-- Roles are no longer configurable. Assign users and pending invitations that
-- reference removed roles to the standard Employee role before deleting them.
UPDATE users
SET role_id = (SELECT role_id FROM roles WHERE role_code = 'employee')
WHERE role_id NOT IN (
    SELECT role_id FROM roles WHERE role_code IN ('client_admin', 'manager', 'employee')
);

UPDATE user_invitations
SET role_id = (SELECT role_id FROM roles WHERE role_code = 'employee')
WHERE role_id NOT IN (
    SELECT role_id FROM roles WHERE role_code IN ('client_admin', 'manager', 'employee')
);

-- Clear self references so obsolete roles can be removed safely.
UPDATE roles SET parent_role_id = NULL
WHERE role_code NOT IN ('client_admin', 'manager', 'employee');

DELETE FROM roles
WHERE role_code NOT IN ('client_admin', 'manager', 'employee');

-- Reassert the default reporting chain after cleanup.
UPDATE roles AS manager
SET parent_role_id = admin.role_id
FROM roles AS admin
WHERE manager.role_code = 'manager' AND admin.role_code = 'client_admin';

UPDATE roles AS employee
SET parent_role_id = manager.role_id
FROM roles AS manager
WHERE employee.role_code = 'employee' AND manager.role_code = 'manager';

INSERT INTO schema_migrations (migration_name)
VALUES ('024_reset_default_roles_remove_catalog_hierarchy')
ON CONFLICT (migration_name) DO NOTHING;
