BEGIN;

DELETE FROM client_navigation_submenus
 WHERE menu_key = 'healthcare_crm'
   AND submenu_key = 'leave-management';

UPDATE client_navigation_submenus
   SET submenu_label = 'Roster'
 WHERE menu_key = 'healthcare_crm' AND submenu_key = 'roster-management';

UPDATE client_navigation_submenus
   SET submenu_label = 'Availability'
 WHERE menu_key = 'healthcare_crm' AND submenu_key = 'availability';

COMMIT;
