BEGIN;

UPDATE public.module_definitions
SET name = 'Field Force Management',
    description = 'Sales representatives, customer visits, planning and check-ins.',
    module_type = 'industry',
    category_code = 'INDUSTRY',
    is_core = false,
    active = true,
    parent_id = NULL,
    sort_order = 260,
    configuration = COALESCE(configuration, '{}'::jsonb) || '{"industries":["field_sales","sales","fmcg"]}'::jsonb,
    updated_at = NOW()
WHERE code = 'field_sales';

-- Preserve the established feature codes while aligning their catalog names,
-- descriptions, hierarchy, and display order with the Field Force menu.
UPDATE public.module_definitions
SET name = 'GPS & Location Tracking',
    description = 'Real-time location capture, geo-fencing, and check-in coordinates.',
    category_code = 'INDUSTRY', active = true,
    parent_id = (SELECT id FROM public.module_definitions WHERE code = 'field_sales'),
    sort_order = 3,
    configuration = COALESCE(configuration, '{}'::jsonb) || '{"navigation_key":"gps-location-tracking","route":"/module/field-sales/gps"}'::jsonb,
    updated_at = NOW()
WHERE code = 'field_sales_gps';

UPDATE public.module_definitions
SET name = 'Visits / Check-in',
    description = 'Customer site visits, meeting minutes, and outcome logging.',
    category_code = 'INDUSTRY', active = true,
    parent_id = (SELECT id FROM public.module_definitions WHERE code = 'field_sales'),
    sort_order = 4,
    configuration = COALESCE(configuration, '{}'::jsonb) || '{"navigation_key":"visits-check-in","route":"/module/field-sales/visits"}'::jsonb,
    updated_at = NOW()
WHERE code = 'field_sales_visits';

UPDATE public.module_definitions
SET name = 'Route & Beat Planning',
    description = 'Optimized multi-stop route plans and territory maps.',
    category_code = 'INDUSTRY', active = true,
    parent_id = (SELECT id FROM public.module_definitions WHERE code = 'field_sales'),
    sort_order = 5,
    configuration = COALESCE(configuration, '{}'::jsonb) || '{"navigation_key":"route-beat-planning","route":"/module/field-sales/routes"}'::jsonb,
    updated_at = NOW()
WHERE code = 'field_sales_routes';

-- The old combined capability is replaced by separate attendance and expense
-- entitlements so each menu can be enabled independently.
UPDATE public.module_definitions
SET name = 'Field Attendance & Expenses (Legacy)',
    category_code = 'LEGACY', active = false, updated_at = NOW()
WHERE code = 'field_attendance_expenses';

INSERT INTO public.module_definitions
  (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
VALUES
  (gen_random_uuid(), 'Field Dashboard', 'field_sales_dashboard', 'Field operations overview, activity totals, and team status.', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'field_sales'), 1, '{"navigation_key":"field-dashboard","route":"/module/field-sales/dashboard"}'::jsonb),
  (gen_random_uuid(), 'Field Team', 'field_sales_team', 'Field representative roster, assignments, and team activity.', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'field_sales'), 2, '{"navigation_key":"field-team","route":"/module/field-sales/team"}'::jsonb),
  (gen_random_uuid(), 'Field Attendance', 'field_sales_attendance', 'Field agent attendance, check-in, and check-out records.', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'field_sales'), 6, '{"navigation_key":"field-attendance","route":"/module/field-sales/attendance"}'::jsonb),
  (gen_random_uuid(), 'Expense Management', 'field_sales_expenses', 'Field expense submissions, review, and reimbursement status.', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'field_sales'), 7, '{"navigation_key":"expense-management","route":"/module/field-sales/expenses"}'::jsonb),
  (gen_random_uuid(), 'Field Reports', 'field_sales_reports', 'Field activity, visit, attendance, and expense reports.', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'field_sales'), 8, '{"navigation_key":"field-reports","route":"/module/field-sales/reports"}'::jsonb),
  (gen_random_uuid(), 'Field Force Settings', 'field_sales_settings', 'Workspace configuration for field force operations.', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'field_sales'), 9, '{"navigation_key":"field-force-settings","route":"/module/field-sales/settings"}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  module_type = EXCLUDED.module_type,
  category_code = EXCLUDED.category_code,
  is_core = EXCLUDED.is_core,
  active = EXCLUDED.active,
  parent_id = EXCLUDED.parent_id,
  sort_order = EXCLUDED.sort_order,
  configuration = COALESCE(public.module_definitions.configuration, '{}'::jsonb) || EXCLUDED.configuration,
  updated_at = NOW();

-- Preserve tenants that had the previous combined attendance/expenses feature
-- enabled by granting both of its new child capabilities once.
INSERT INTO public.tenant_features
  (tenant_id, module_id, feature_code, enabled, source, configuration)
SELECT tf.tenant_id, child.id, child.code, true,
       COALESCE(tf.source, 'CUSTOM'), COALESCE(tf.configuration, '{}'::jsonb)
FROM public.tenant_features tf
JOIN public.module_definitions legacy ON legacy.code = tf.feature_code
JOIN public.module_definitions child
  ON child.code IN ('field_sales_attendance', 'field_sales_expenses')
WHERE legacy.code = 'field_attendance_expenses'
  AND tf.enabled = true
ON CONFLICT (tenant_id, feature_code) DO NOTHING;

COMMIT;
