BEGIN;

ALTER TABLE client_navigation_submenus
  ADD COLUMN IF NOT EXISTS parent_submenu_key VARCHAR(100);

-- Preserve the existing parent menus while wiring every nested page to its
-- own independently assignable module entitlement.
UPDATE client_navigation_submenus SET module_code='hc_patient_management'
 WHERE menu_key='healthcare_crm' AND submenu_key='patients';
UPDATE client_navigation_submenus SET module_code='hc_patient_registration', parent_submenu_key='patients', submenu_label='Patient Registration', submenu_path='/module/healthcare/patients', sort_order=1
 WHERE menu_key='healthcare_crm' AND submenu_key='patient-registration';
UPDATE client_navigation_submenus SET module_code='hc_appointment_management', parent_submenu_key='patients', submenu_label='Appointment', sort_order=2
 WHERE menu_key='healthcare_crm' AND submenu_key='appointments';
UPDATE client_navigation_submenus SET module_code='hc_feedback_complaints', parent_submenu_key='patients', sort_order=3
 WHERE menu_key='healthcare_crm' AND submenu_key='feedback';

UPDATE client_navigation_submenus SET module_code='hc_doctor_management'
 WHERE menu_key='healthcare_crm' AND submenu_key='doctors';
UPDATE client_navigation_submenus SET module_code='hc_doctor_registration', parent_submenu_key='doctors', submenu_label='Doctor Registration'
 WHERE menu_key='healthcare_crm' AND submenu_key='doctor-registration';
UPDATE client_navigation_submenus SET module_code='hc_doctor_roster', parent_submenu_key='doctors', submenu_label='Roster'
 WHERE menu_key='healthcare_crm' AND submenu_key='roster-management';
UPDATE client_navigation_submenus SET module_code='hc_doctor_availability', parent_submenu_key='doctors', submenu_label='Availability'
 WHERE menu_key='healthcare_crm' AND submenu_key='availability';
UPDATE client_navigation_submenus SET module_code='hc_doctor_performance', parent_submenu_key='doctors', submenu_label='Doctor Performance'
 WHERE menu_key='healthcare_crm' AND submenu_key='performance';
UPDATE client_navigation_submenus SET module_code='hc_doctor_reports', parent_submenu_key='doctors', submenu_label='Doctor Reports'
 WHERE menu_key='healthcare_crm' AND submenu_key='reports';

INSERT INTO client_navigation_submenus
  (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active, parent_submenu_key, module_code)
VALUES
  ('healthcare_crm','patient-registration','Patient Registration','/module/healthcare/patients',1,true,'patients','hc_patient_registration'),
  ('healthcare_crm','appointments','Appointment','/module/healthcare/appointments',2,true,'patients','hc_appointment_management'),
  ('healthcare_crm','feedback','Feedback & Complaints','/module/healthcare/feedback',3,true,'patients','hc_feedback_complaints'),
  ('healthcare_crm','doctor-registration','Doctor Registration','/module/healthcare/doctors/registration',1,true,'doctors','hc_doctor_registration'),
  ('healthcare_crm','roster-management','Roster','/module/healthcare/doctors/roster',2,true,'doctors','hc_doctor_roster'),
  ('healthcare_crm','availability','Availability','/module/healthcare/doctors/availability',3,true,'doctors','hc_doctor_availability'),
  ('healthcare_crm','performance','Doctor Performance','/module/healthcare/doctors/performance',4,true,'doctors','hc_doctor_performance'),
  ('healthcare_crm','reports','Doctor Reports','/module/healthcare/doctors/reports',5,true,'doctors','hc_doctor_reports')
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label=EXCLUDED.submenu_label,
  submenu_path=EXCLUDED.submenu_path,
  sort_order=EXCLUDED.sort_order,
  is_active=true,
  parent_submenu_key=EXCLUDED.parent_submenu_key,
  module_code=EXCLUDED.module_code;

COMMIT;
