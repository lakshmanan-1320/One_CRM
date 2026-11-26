BEGIN;

-- Patient and doctor management remain individually assignable parent modules.
-- Their navigation pages are separate child entitlements so each can be
-- enabled or disabled independently for a tenant.
UPDATE public.module_definitions
   SET parent_id = (SELECT id FROM public.module_definitions WHERE code = 'hc_patient_management'),
       sort_order = CASE code WHEN 'hc_appointment_management' THEN 2 ELSE 3 END,
       configuration = COALESCE(configuration, '{}'::jsonb) || jsonb_build_object(
         'navigation_key', CASE code WHEN 'hc_appointment_management' THEN 'appointments' ELSE 'feedback' END,
         'route', CASE code WHEN 'hc_appointment_management' THEN '/module/healthcare/appointments' ELSE '/module/healthcare/feedback' END
       ),
       updated_at = NOW()
 WHERE code IN ('hc_appointment_management', 'hc_feedback_complaints');

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) - 'navigation_key' - 'route',
       updated_at = NOW()
 WHERE code = 'hc_patient_management';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) || '{"navigation_key":"doctors","route":"/module/healthcare/doctors"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'hc_doctor_management';

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
VALUES
  (gen_random_uuid(), 'Patient Registration', 'hc_patient_registration', 'Patient registration and master medical records', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code='hc_patient_management'), 1, '{"navigation_key":"patient-registration","route":"/module/healthcare/patients"}'::jsonb),
  (gen_random_uuid(), 'Doctor Registration', 'hc_doctor_registration', 'Doctor directory and registration', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code='hc_doctor_management'), 1, '{"navigation_key":"doctor-registration","route":"/module/healthcare/doctors/registration"}'::jsonb),
  (gen_random_uuid(), 'Doctor Roster', 'hc_doctor_roster', 'Doctor roster management', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code='hc_doctor_management'), 2, '{"navigation_key":"roster-management","route":"/module/healthcare/doctors/roster"}'::jsonb),
  (gen_random_uuid(), 'Doctor Availability', 'hc_doctor_availability', 'Doctor availability management', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code='hc_doctor_management'), 3, '{"navigation_key":"availability","route":"/module/healthcare/doctors/availability"}'::jsonb),
  (gen_random_uuid(), 'Doctor Performance', 'hc_doctor_performance', 'Doctor performance analytics', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code='hc_doctor_management'), 4, '{"navigation_key":"performance","route":"/module/healthcare/doctors/performance"}'::jsonb),
  (gen_random_uuid(), 'Doctor Reports', 'hc_doctor_reports', 'Doctor reports', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code='hc_doctor_management'), 5, '{"navigation_key":"reports","route":"/module/healthcare/doctors/reports"}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, category_code=EXCLUDED.category_code,
  active=true, parent_id=EXCLUDED.parent_id, sort_order=EXCLUDED.sort_order,
  configuration=EXCLUDED.configuration, updated_at=NOW();

-- Existing tenants inherit the current parent assignment for newly split
-- pages, so applying this migration does not unexpectedly hide navigation.
INSERT INTO public.tenant_features (tenant_id, module_id, feature_code, enabled, source, configuration)
SELECT tf.tenant_id, child.id, child.code, tf.enabled, tf.source, '{}'::jsonb
  FROM public.tenant_features tf
  JOIN public.module_definitions parent ON parent.code IN ('hc_patient_management','hc_doctor_management')
  JOIN public.module_definitions child ON child.parent_id=parent.id
 WHERE (tf.module_id=parent.id OR tf.feature_code=parent.code)
   AND child.code IN ('hc_patient_registration','hc_doctor_registration','hc_doctor_roster','hc_doctor_availability','hc_doctor_performance','hc_doctor_reports')
ON CONFLICT (tenant_id, feature_code) DO NOTHING;

COMMIT;
