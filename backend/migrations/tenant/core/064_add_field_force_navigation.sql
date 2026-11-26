INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active)
VALUES ('field_sales', 'Field Force Management', '/module/field-sales', 'field_sales', 45, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
VALUES
  ('field_sales', 'field-dashboard', 'Field Dashboard', '/module/field-sales/dashboard', 1, true),
  ('field_sales', 'field-team', 'Field Team', '/module/field-sales/team', 2, true),
  ('field_sales', 'gps-location-tracking', 'GPS & Location Tracking', '/module/field-sales/gps', 3, true),
  ('field_sales', 'visits-check-in', 'Visits / Check-in', '/module/field-sales/visits', 4, true),
  ('field_sales', 'route-beat-planning', 'Route & Beat Planning', '/module/field-sales/routes', 5, true),
  ('field_sales', 'field-attendance', 'Field Attendance', '/module/field-sales/attendance', 6, true),
  ('field_sales', 'expense-management', 'Expense Management', '/module/field-sales/expenses', 7, true),
  ('field_sales', 'field-reports', 'Field Reports', '/module/field-sales/reports', 8, true),
  ('field_sales', 'field-force-settings', 'Field Force Settings', '/module/field-sales/settings', 9, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
