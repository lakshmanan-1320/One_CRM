-- TENANT CORE MIGRATION: 047
-- Domain: Per-user SMS access (Communication -> SMS)
-- The Client Admin grants it in User Management like any other menu:
--   view   = see SMS history (SMS page, lead SMS tab)
--   create = send SMS to leads
-- Shown only when the SMS module is enabled for the company (panel/users services).

INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active) VALUES
  ('communication', 'Communication', '/module/sms', 'communication', 40, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  icon = EXCLUDED.icon,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('communication', 'sms', 'SMS', '/module/sms', 1, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  is_active = true;

INSERT INTO schema_migrations (migration_name) VALUES ('047_add_sms_navigation_access')
    ON CONFLICT (migration_name) DO NOTHING;
