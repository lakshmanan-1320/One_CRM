INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
SELECT
  gen_random_uuid(),
  'Meetings',
  'comm_meetings',
  'Zoom and meeting provider integration',
  'core',
  'COMMON',
  false,
  true,
  parent.id,
  5,
  '{"industries":["all"]}'::jsonb
FROM public.module_definitions AS parent
WHERE parent.code = 'communication'
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  module_type = EXCLUDED.module_type,
  category_code = EXCLUDED.category_code,
  active = true,
  parent_id = EXCLUDED.parent_id,
  sort_order = EXCLUDED.sort_order,
  configuration = EXCLUDED.configuration,
  updated_at = NOW();

INSERT INTO schema_migrations (migration_name)
VALUES ('033_add_meetings_to_communication_catalog')
ON CONFLICT (migration_name) DO NOTHING;
