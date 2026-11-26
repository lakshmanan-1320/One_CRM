BEGIN;

DELETE FROM role_navigation_permissions
 WHERE menu_key = 'healthcare_crm'
   AND submenu_key = 'settings';

DELETE FROM client_navigation_submenus
 WHERE menu_key = 'healthcare_crm'
   AND submenu_key = 'settings';

COMMIT;
