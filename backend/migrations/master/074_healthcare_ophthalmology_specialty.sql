BEGIN;

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
VALUES
  (gen_random_uuid(), 'Ophthalmology', 'ophthalmology_crm', 'Ophthalmology specialty features for Healthcare CRM clients', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='healthcare_crm'), 20,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology","route":"/module/healthcare/ophthalmology/vision-refraction-tests"}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code, active=true, parent_id=EXCLUDED.parent_id,
  sort_order=EXCLUDED.sort_order, configuration=EXCLUDED.configuration, updated_at=NOW();

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
VALUES
  (gen_random_uuid(), 'Vision & Refraction Tests', 'hc_ophthalmology_vision_tests', 'Record visual acuity, refraction measurements, and prescription test results.', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='ophthalmology_crm'), 1,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-vision-refraction-tests","route":"/module/healthcare/ophthalmology/vision-refraction-tests"}'::jsonb),
  (gen_random_uuid(), 'Eye Examination', 'hc_ophthalmology_eye_examination', 'Capture eye examination findings and clinical observations.', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='ophthalmology_crm'), 2,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-eye-examination","route":"/module/healthcare/ophthalmology/eye-examination"}'::jsonb),
  (gen_random_uuid(), 'Diagnostics & Imaging', 'hc_ophthalmology_diagnostics_imaging', 'Track ophthalmology diagnostic tests, imaging requests, and results.', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='ophthalmology_crm'), 3,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-diagnostics-imaging","route":"/module/healthcare/ophthalmology/diagnostics-imaging"}'::jsonb),
  (gen_random_uuid(), 'Diagnosis & Treatment Plan', 'hc_ophthalmology_treatment_plan', 'Document eye diagnoses and the associated treatment plan.', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='ophthalmology_crm'), 4,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-treatment-plan","route":"/module/healthcare/ophthalmology/treatment-plan"}'::jsonb),
  (gen_random_uuid(), 'Surgery & Procedure Planning', 'hc_ophthalmology_surgery_planning', 'Plan ophthalmic surgeries and procedures, including scheduling and follow-up.', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='ophthalmology_crm'), 5,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-surgery-planning","route":"/module/healthcare/ophthalmology/surgery-planning"}'::jsonb),
  (gen_random_uuid(), 'Optical & Prescription', 'hc_ophthalmology_optical_prescription', 'Manage optical prescriptions and eyewear recommendations.', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='ophthalmology_crm'), 6,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-optical-prescription","route":"/module/healthcare/ophthalmology/optical-prescription"}'::jsonb),
  (gen_random_uuid(), 'Ophthalmology Reports', 'hc_ophthalmology_reports', 'View specialty reports for examinations, diagnoses, procedures, and follow-ups.', 'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code='ophthalmology_crm'), 7,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-reports","route":"/module/healthcare/ophthalmology/reports"}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code, active=true, parent_id=EXCLUDED.parent_id,
  sort_order=EXCLUDED.sort_order, configuration=EXCLUDED.configuration, updated_at=NOW();

COMMIT;
