-- MASTER DATABASE MIGRATION: 017
-- Purpose: Add Departments menu and submenus to platform navigation catalog
-- Database: Unified_CRM

-- Insert Departments into platform_navigation_menus
INSERT INTO platform_navigation_menus (menu_key, menu_label, menu_path, icon, sort_order, is_active)
VALUES ('departments', 'Departments', '/platform/departments', 'departments', 25, true)
ON CONFLICT (menu_key) DO UPDATE SET
    menu_label = EXCLUDED.menu_label,
    menu_path = EXCLUDED.menu_path,
    icon = EXCLUDED.icon,
    sort_order = EXCLUDED.sort_order,
    is_active = true;

-- Insert All Departments into platform_navigation_submenus
INSERT INTO platform_navigation_submenus (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
VALUES ('departments', 'all_departments', 'All Departments', '/platform/departments', 10, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
    submenu_label = EXCLUDED.submenu_label,
    submenu_path = EXCLUDED.submenu_path,
    sort_order = EXCLUDED.sort_order,
    is_active = true;

-- Record migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('017_add_departments_navigation')
ON CONFLICT (migration_name) DO NOTHING;
