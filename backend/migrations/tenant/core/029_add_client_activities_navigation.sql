INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active) VALUES
  ('activities', 'Activities', '/module/activities', 'activities', 30, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('activities', 'task', 'Task', '/module/tasks', 1, true),
  ('activities', 'meetings', 'Meetings', '/module/meetings', 2, true),
  ('activities', 'follow-ups', 'Follow-ups', '/module/follow-ups', 3, true),
  ('activities', 'calls', 'Calls', '/module/calls', 4, true),
  ('activities', 'notes', 'Notes', '/module/notes', 5, true),
  ('activities', 'reminders', 'Reminders', '/module/reminders', 6, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
