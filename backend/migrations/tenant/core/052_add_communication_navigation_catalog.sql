-- TENANT CORE MIGRATION: 052
-- Domain: Complete Communication Navigation Catalog (Mail Inbox, WhatsApp, SMS, Call Logs, Auto Dialer)
-- Allows Client Admins to grant granular view/create/edit/delete access in User Management.

INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active) VALUES
  ('communication', 'Communication', '/module/mail-inbox', 'communication', 40, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  icon = EXCLUDED.icon,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('communication', 'mail_inbox', 'Mail Inbox', '/module/mail-inbox', 1, true),
  ('communication', 'whatsapp', 'WhatsApp', '/module/whatsapp', 2, true),
  ('communication', 'sms', 'SMS', '/module/sms', 3, true),
  ('communication', 'call_logs', 'Call Logs', '/module/calls', 4, true),
  ('communication', 'auto_dialer', 'Auto Dialer', '/module/auto-dialer', 5, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO schema_migrations (migration_name) VALUES ('052_add_communication_navigation_catalog')
    ON CONFLICT (migration_name) DO NOTHING;

