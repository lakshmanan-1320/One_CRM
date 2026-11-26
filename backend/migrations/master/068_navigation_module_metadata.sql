BEGIN;

-- Connect existing navigation keys to their module entitlements. Future
-- module pages use this same configuration contract.
UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"leads","route":"/module/leads"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'lead_management';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"catalog","route":"/module/catalog"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'product_catalog';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"products_services","route":"/module/catalog"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'product_service_catalog';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"sms","route":"/module/sms"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'comm_sms';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"whatsapp","route":"/module/whatsapp"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'comm_whatsapp';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"mail_inbox","route":"/module/mail-inbox"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'comm_mail';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"call_logs","route":"/module/calls"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'comm_calling';

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
SELECT gen_random_uuid(), 'Auto Dialer', 'comm_auto_dialer',
       'Campaign based outbound calling and dialer management',
       'core', 'COMMON', false, true, parent.id, 8,
       '{"navigation_key":"auto_dialer","route":"/module/auto-dialer","industries":["all"]}'::jsonb
  FROM public.module_definitions parent
 WHERE parent.code='communication'
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name,
  active=true,
  parent_id=EXCLUDED.parent_id,
  configuration=COALESCE(public.module_definitions.configuration,'{}'::jsonb)||EXCLUDED.configuration,
  updated_at=NOW();

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"all-documents","route":"/module/documents"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'documents_attachments';

UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"document-builder","route":"/module/documents/builder"}'::jsonb,
       updated_at = NOW()
 WHERE code = 'document_templates';

-- Connect healthcare module entitlements to the existing tenant navigation keys.
UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) || jsonb_build_object(
         'navigation_key', map.navigation_key,
         'route', map.route
       ),
       updated_at = NOW()
  FROM (VALUES
    ('hc_patient_management', 'patients', '/module/healthcare/patients'),
    ('hc_patient_enquiries', 'enquiries', '/module/healthcare/enquiries'),
    ('hc_appointment_management', 'appointments', '/module/healthcare/appointments'),
    ('hc_doctor_management', 'doctors', '/module/healthcare/doctors'),
    ('hc_department_management', 'departments', '/module/healthcare/departments'),
    ('hc_corporate_insurance_tieups', 'corporate-tieups', '/module/healthcare/corporate-tieups'),
    ('hc_patient_communication', 'communication', '/module/healthcare/communication'),
    ('hc_insurance_tpa', 'insurance', '/module/healthcare/insurance'),
    ('hc_feedback_complaints', 'feedback', '/module/healthcare/feedback')
  ) AS map(code, navigation_key, route)
 WHERE module_definitions.code = map.code
   AND module_definitions.parent_id = (
     SELECT id FROM public.module_definitions WHERE code='healthcare_crm'
   );

COMMIT;
