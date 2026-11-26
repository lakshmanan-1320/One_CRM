UPDATE client_navigation_submenus
   SET submenu_label='Appointment',parent_submenu_key='patients',sort_order=2
 WHERE menu_key='healthcare_crm' AND submenu_key='appointments';
