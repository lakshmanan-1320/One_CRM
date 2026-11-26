-- Restore the Task page under Activities while keeping the standalone Tasks
-- menu and legacy Activities task lists removed.
INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
SELECT 'activities', 'task', 'Task', '/module/tasks', 1, true
WHERE EXISTS (SELECT 1 FROM client_navigation_menus WHERE menu_key = 'activities')
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
