BEGIN;

ALTER TABLE client_navigation_submenus
  ADD COLUMN IF NOT EXISTS parent_submenu_key VARCHAR(100);

DELETE FROM role_navigation_permissions
 WHERE menu_key = 'healthcare_crm' AND submenu_key = 'enquiries';

DELETE FROM client_navigation_submenus
 WHERE menu_key = 'healthcare_crm' AND submenu_key = 'enquiries';

INSERT INTO client_navigation_submenus
  (menu_key,submenu_key,submenu_label,submenu_path,sort_order,is_active,parent_submenu_key,module_code)
VALUES
  ('healthcare_crm','patient-registration','Patient Registration','/module/healthcare/patients',1,true,'patients','hc_patient_management')
ON CONFLICT (menu_key,submenu_key) DO UPDATE SET
  submenu_label=EXCLUDED.submenu_label,
  submenu_path=EXCLUDED.submenu_path,
  sort_order=EXCLUDED.sort_order,
  is_active=true,
  parent_submenu_key=EXCLUDED.parent_submenu_key,
  module_code=EXCLUDED.module_code;

UPDATE client_navigation_submenus
   SET submenu_label='Appointment',sort_order=2,parent_submenu_key='patients'
 WHERE menu_key='healthcare_crm' AND submenu_key='appointments';

UPDATE client_navigation_submenus
   SET sort_order=3,parent_submenu_key='patients'
 WHERE menu_key='healthcare_crm' AND submenu_key='feedback';

COMMIT;
