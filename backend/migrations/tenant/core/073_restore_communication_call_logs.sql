-- Call Logs remains a Communication submenu; only the standalone Calls menu
-- and Activities -> Calls entry were removed.
INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
SELECT 'communication', 'call_logs', 'Call Logs', '/module/calls', 4, true
WHERE EXISTS (SELECT 1 FROM client_navigation_menus WHERE menu_key = 'communication')
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
