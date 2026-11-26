BEGIN;

DELETE FROM role_navigation_permissions
 WHERE menu_key='healthcare_crm' AND submenu_key='communication';

DELETE FROM client_navigation_submenus
 WHERE menu_key='healthcare_crm' AND submenu_key='communication';

COMMIT;
