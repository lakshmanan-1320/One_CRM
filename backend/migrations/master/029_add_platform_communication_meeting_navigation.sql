INSERT INTO platform_navigation_menus (
  menu_key, menu_label, menu_path, icon, sort_order, is_active
)
VALUES ('communication', 'Communication', '/platform/meetings', 'communication', 27, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO platform_navigation_submenus (
  menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active
)
VALUES ('communication', 'meeting', 'Meeting', '/platform/meetings', 10, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
