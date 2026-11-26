BEGIN;

UPDATE client_navigation_menus
   SET module_code = 'user_management'
 WHERE menu_key = 'users';

UPDATE client_navigation_submenus
   SET module_code = 'user_management'
 WHERE menu_key = 'users'
   AND submenu_key IN ('add-users', 'create-hierarchy');

INSERT INTO schema_migrations (migration_name)
VALUES ('088_user_management_module_entitlement')
ON CONFLICT (migration_name) DO NOTHING;

COMMIT;
