BEGIN;

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active,
   parent_id, sort_order, configuration)
VALUES
  (gen_random_uuid(), 'User Management', 'user_management',
   'Workspace users, role hierarchy, and access policies',
   'core', 'COMMON', false, true, NULL, 10,
   '{"navigation_key":"users","route":"/module/users/add","icon":"users","industries":["all"]}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  module_type = EXCLUDED.module_type,
  category_code = EXCLUDED.category_code,
  is_core = false,
  active = true,
  parent_id = NULL,
  sort_order = EXCLUDED.sort_order,
  configuration = COALESCE(public.module_definitions.configuration, '{}'::jsonb) || EXCLUDED.configuration,
  updated_at = NOW();

COMMIT;
