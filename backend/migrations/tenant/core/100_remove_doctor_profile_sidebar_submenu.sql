BEGIN;

DELETE FROM client_navigation_submenus
 WHERE menu_key = 'healthcare_crm'
   AND submenu_key = 'doctor-profiles';

COMMIT;
