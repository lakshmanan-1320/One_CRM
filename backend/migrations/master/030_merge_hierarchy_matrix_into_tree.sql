-- MASTER DATABASE MIGRATION: 030
-- Purpose: Hierarchy Matrix is now a tab inside the Hierarchy Tree page.
-- Organization Hierarchy keeps two permissioned pages: Hierarchy Tree and Role Hierarchy.

-- Preserve access: anyone granted Matrix actions gets the same actions on Tree.
INSERT INTO platform_user_navigation_permissions (platform_user_id, menu_key, submenu_key, action_code)
SELECT platform_user_id, 'hierarchy', 'hierarchy_tree', action_code
FROM platform_user_navigation_permissions
WHERE menu_key = 'hierarchy' AND submenu_key = 'hierarchy_matrix'
ON CONFLICT DO NOTHING;

DELETE FROM platform_user_navigation_permissions
WHERE menu_key = 'hierarchy' AND submenu_key = 'hierarchy_matrix';

DELETE FROM platform_navigation_submenus
WHERE menu_key = 'hierarchy' AND submenu_key = 'hierarchy_matrix';

UPDATE platform_navigation_submenus
SET sort_order = 20
WHERE menu_key = 'hierarchy' AND submenu_key = 'role_hierarchy';
