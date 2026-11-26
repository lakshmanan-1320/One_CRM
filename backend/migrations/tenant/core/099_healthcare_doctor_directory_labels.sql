BEGIN;

UPDATE client_navigation_submenus
   SET submenu_label = 'Doctor Directory'
 WHERE menu_key = 'healthcare_crm' AND submenu_key = 'doctor-registration';

UPDATE client_navigation_submenus
   SET submenu_label = 'Doctor Profile'
 WHERE menu_key = 'healthcare_crm' AND submenu_key = 'doctor-profiles';

COMMIT;
