-- TENANT CORE MIGRATION: 056
-- Domain: Products & Services / Catalogue Navigation Access
-- Enables Client Admins to grant granular view/create/edit/delete menu access in User Management.

INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active) VALUES
  ('catalog', 'Catalogue', '/module/catalog', 'package', 25, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('catalog', 'products_services', 'Products & Services', '/module/catalog', 1, true),
  ('catalog', 'categories', 'Categories', '/module/catalog/categories', 2, true),
  ('catalog', 'settings', 'Catalogue Settings', '/module/catalog/settings', 3, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO schema_migrations (migration_name) VALUES ('056_add_catalog_navigation_catalog')
  ON CONFLICT (migration_name) DO NOTHING;

