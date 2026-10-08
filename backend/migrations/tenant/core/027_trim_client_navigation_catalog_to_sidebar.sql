-- Keep the access catalog aligned with the current client sidebar.
-- Future sidebar entries can be added explicitly to these tenant catalog tables.
DELETE FROM client_navigation_submenus
WHERE NOT (menu_key = 'users' AND submenu_key IN ('add-users', 'create-hierarchy'));

DELETE FROM client_navigation_menus
WHERE menu_key NOT IN ('dashboard', 'users');

UPDATE client_navigation_menus
SET menu_label = 'Dashboard', menu_path = '/', icon = 'dashboard', sort_order = 0, is_active = true
WHERE menu_key = 'dashboard';

UPDATE client_navigation_menus
SET menu_label = 'User Management', menu_path = '/module/users/add', icon = 'users', sort_order = 20, is_active = true
WHERE menu_key = 'users';

INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active) VALUES
  ('dashboard', 'Dashboard', '/', 'dashboard', 0, true),
  ('users', 'User Management', '/module/users/add', 'users', 20, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('users', 'add-users', 'Add Users', '/module/users/add', 1, true),
  ('users', 'create-hierarchy', 'Create hierarchy', '/module/users/roles', 2, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
