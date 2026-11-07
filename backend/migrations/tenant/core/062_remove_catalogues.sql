-- ============================================================================
-- Migration 062: Remove catalogues (named product collections with own prices).
-- Not needed: products keep a single base price. Drops the two catalogue
-- tables and the "Catalogues" menu item with any role access to it.
-- Products, product types and categories are not touched.
-- ============================================================================

DROP TABLE IF EXISTS catalog_catalog_items;
DROP TABLE IF EXISTS catalog_catalogs;

DELETE FROM client_user_navigation_permissions WHERE menu_key = 'catalog' AND submenu_key = 'catalogues';
DELETE FROM client_navigation_submenus WHERE menu_key = 'catalog' AND submenu_key = 'catalogues';

-- Menu order without catalogues.
UPDATE client_navigation_submenus SET sort_order = 2 WHERE menu_key = 'catalog' AND submenu_key = 'categories';
UPDATE client_navigation_submenus SET sort_order = 3 WHERE menu_key = 'catalog' AND submenu_key = 'settings';

INSERT INTO schema_migrations (migration_name) VALUES ('062_remove_catalogues')
  ON CONFLICT (migration_name) DO NOTHING;
