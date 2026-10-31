-- MASTER MIGRATION: 055
-- Domain: SMS Integration - Add BulkSMS provider entitlement to module_definitions under comm_sms

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
SELECT gen_random_uuid(), 'BulkSMS', 'comm_sms_bulksms', 'BulkSMS SMS provider integration',
       'core', 'COMMON', false, true, sms.id, 2, '{"industries":["all"]}'::jsonb
  FROM public.module_definitions AS sms
 WHERE sms.code = 'comm_sms'
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  active = true,
  parent_id = EXCLUDED.parent_id,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO schema_migrations (migration_name)
VALUES ('055_add_bulksms_to_module_definitions')
ON CONFLICT (migration_name) DO NOTHING;

