INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
SELECT
  gen_random_uuid(), provider.name, provider.code, provider.description,
  'core', 'COMMON', false, true, meetings.id, provider.sort_order,
  '{"industries":["all"]}'::jsonb
FROM public.module_definitions AS meetings
CROSS JOIN (VALUES
  ('Zoom', 'comm_meeting_zoom', 'Zoom meeting provider integration', 1),
  ('Google Meet', 'comm_meeting_google_meet', 'Google Meet provider integration', 2),
  ('Zoho Meeting', 'comm_meeting_zoho', 'Zoho Meeting provider integration', 3),
  ('Microsoft Teams', 'comm_meeting_teams', 'Microsoft Teams meeting provider integration', 4)
) AS provider(name, code, description, sort_order)
WHERE meetings.code = 'comm_meetings'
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
VALUES ('034_add_meeting_provider_entitlements')
ON CONFLICT (migration_name) DO NOTHING;
