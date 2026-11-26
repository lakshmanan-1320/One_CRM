BEGIN;

-- Repair parent links when the original Ophthalmology seed was applied by a
-- PostgreSQL version that evaluated same-statement parent lookups before the
-- new parent row became visible.
UPDATE public.module_definitions AS feature
   SET parent_id = specialty.id,
       updated_at = NOW()
  FROM public.module_definitions AS specialty
 WHERE specialty.code = 'ophthalmology_crm'
   AND feature.code IN (
     'hc_ophthalmology_vision_tests',
     'hc_ophthalmology_eye_examination',
     'hc_ophthalmology_diagnostics_imaging',
     'hc_ophthalmology_treatment_plan',
     'hc_ophthalmology_surgery_planning',
     'hc_ophthalmology_optical_prescription',
     'hc_ophthalmology_reports'
   );

COMMIT;
