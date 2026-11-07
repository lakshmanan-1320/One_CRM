-- TENANT CORE MIGRATION: 061
-- Domain: Products & Services / Catalogue navigation
-- Catalogues get their own menu item (like Price Books in enterprise CRMs).
-- Order: Products & Services, Catalogues, Categories, Catalogue Settings.
-- Settings stays a separate item, so Client Admins can keep it for admins only.

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('catalog', 'products_services', 'Products & Services', '/module/catalog', 1, true),
  ('catalog', 'catalogues', 'Catalogues', '/module/catalog/catalogues', 2, true),
  ('catalog', 'categories', 'Categories', '/module/catalog/categories', 3, true),
  ('catalog', 'settings', 'Catalogue Settings', '/module/catalog/settings', 4, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO schema_migrations (migration_name) VALUES ('061_add_catalogues_navigation')
  ON CONFLICT (migration_name) DO NOTHING;
