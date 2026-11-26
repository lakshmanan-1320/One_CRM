BEGIN;

ALTER TABLE client_navigation_submenus
  ADD COLUMN IF NOT EXISTS parent_submenu_key VARCHAR(100);

INSERT INTO client_navigation_submenus
  (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active, parent_submenu_key, module_code)
VALUES
  ('healthcare_crm','ophthalmology','Ophthalmology','/module/healthcare/ophthalmology/vision-refraction-tests',20,true,NULL,'ophthalmology_crm'),
  ('healthcare_crm','ophthalmology-vision-refraction-tests','Vision & Refraction Tests','/module/healthcare/ophthalmology/vision-refraction-tests',1,true,'ophthalmology','hc_ophthalmology_vision_tests'),
  ('healthcare_crm','ophthalmology-eye-examination','Eye Examination','/module/healthcare/ophthalmology/eye-examination',2,true,'ophthalmology','hc_ophthalmology_eye_examination'),
  ('healthcare_crm','ophthalmology-diagnostics-imaging','Diagnostics & Imaging','/module/healthcare/ophthalmology/diagnostics-imaging',3,true,'ophthalmology','hc_ophthalmology_diagnostics_imaging'),
  ('healthcare_crm','ophthalmology-treatment-plan','Diagnosis & Treatment Plan','/module/healthcare/ophthalmology/treatment-plan',4,true,'ophthalmology','hc_ophthalmology_treatment_plan'),
  ('healthcare_crm','ophthalmology-surgery-planning','Surgery & Procedure Planning','/module/healthcare/ophthalmology/surgery-planning',5,true,'ophthalmology','hc_ophthalmology_surgery_planning'),
  ('healthcare_crm','ophthalmology-optical-prescription','Optical & Prescription','/module/healthcare/ophthalmology/optical-prescription',6,true,'ophthalmology','hc_ophthalmology_optical_prescription'),
  ('healthcare_crm','ophthalmology-reports','Ophthalmology Reports','/module/healthcare/ophthalmology/reports',7,true,'ophthalmology','hc_ophthalmology_reports')
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label=EXCLUDED.submenu_label, submenu_path=EXCLUDED.submenu_path,
  sort_order=EXCLUDED.sort_order, is_active=true,
  parent_submenu_key=EXCLUDED.parent_submenu_key, module_code=EXCLUDED.module_code;

COMMIT;
