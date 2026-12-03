BEGIN;

-- Referral Tracking is a Healthcare-wide module (any specialty can receive
-- referrals). Eye Camps is an Ophthalmology specialty feature.
-- The parent row is inserted on its own so the child statements below can
-- resolve it (see 075_repair_ophthalmology_module_hierarchy.sql).
INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
VALUES
  (gen_random_uuid(), 'Referral Tracking', 'hc_referral_tracking',
   'Track patients referred by optometrists, doctors and partners, and their hospital outcome.',
   'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm'), 15,
   '{"industries":["healthcare"],"navigation_key":"referral-tracking","route":"/module/healthcare/referrals"}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name, description = EXCLUDED.description, module_type = EXCLUDED.module_type,
  category_code = EXCLUDED.category_code, active = true, parent_id = EXCLUDED.parent_id,
  sort_order = EXCLUDED.sort_order, configuration = EXCLUDED.configuration, updated_at = NOW();

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
VALUES
  (gen_random_uuid(), 'Referrers', 'hc_referrers',
   'Register optometrists, doctors, optical stores and partners who refer patients.',
   'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code = 'hc_referral_tracking'), 1,
   '{"industries":["healthcare"],"navigation_key":"referrers","route":"/module/healthcare/referrals/referrers"}'::jsonb),
  (gen_random_uuid(), 'Referrals', 'hc_referrals',
   'Follow each referred patient from first contact to visit and surgery.',
   'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code = 'hc_referral_tracking'), 2,
   '{"industries":["healthcare"],"navigation_key":"referrals","route":"/module/healthcare/referrals"}'::jsonb),
  (gen_random_uuid(), 'Referral & Camp Reports', 'hc_referral_reports',
   'Conversion and return-on-investment reports for referrers and eye camps.',
   'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code = 'hc_referral_tracking'), 3,
   '{"industries":["healthcare"],"navigation_key":"referral-reports","route":"/module/healthcare/referrals/reports"}'::jsonb),
  (gen_random_uuid(), 'Eye Camps', 'hc_ophthalmology_eye_camps',
   'Plan eye camps, register attendees and follow up people advised to visit the hospital.',
   'industry', 'INDUSTRY', false, true,
   (SELECT id FROM public.module_definitions WHERE code = 'ophthalmology_crm'), 8,
   '{"industries":["healthcare"],"specialty_industry":"healthcare","navigation_key":"ophthalmology-eye-camps","route":"/module/healthcare/ophthalmology/eye-camps"}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name, description = EXCLUDED.description, module_type = EXCLUDED.module_type,
  category_code = EXCLUDED.category_code, active = true, parent_id = EXCLUDED.parent_id,
  sort_order = EXCLUDED.sort_order, configuration = EXCLUDED.configuration, updated_at = NOW();

-- Repair parent links in case the parent rows were not yet visible above.
UPDATE public.module_definitions AS feature
   SET parent_id = parent.id, updated_at = NOW()
  FROM public.module_definitions AS parent
 WHERE parent.code = 'hc_referral_tracking'
   AND feature.code IN ('hc_referrers', 'hc_referrals', 'hc_referral_reports')
   AND feature.parent_id IS DISTINCT FROM parent.id;

UPDATE public.module_definitions AS feature
   SET parent_id = parent.id, updated_at = NOW()
  FROM public.module_definitions AS parent
 WHERE parent.code = 'ophthalmology_crm'
   AND feature.code = 'hc_ophthalmology_eye_camps'
   AND feature.parent_id IS DISTINCT FROM parent.id;

COMMIT;
