-- MASTER DATABASE MIGRATION: 018
-- Tables: module_definitions, tenant_features
-- Context: Unified_CRM (Master Database)

-- Older installations were created before the module hierarchy columns were
-- present. Add them here before the data updates and child-module inserts.
ALTER TABLE public.module_definitions
    ADD COLUMN IF NOT EXISTS category_code VARCHAR(30) NOT NULL DEFAULT 'COMMON',
    ADD COLUMN IF NOT EXISTS is_core BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.module_definitions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_module_definitions_parent_id
    ON public.module_definitions(parent_id);

-- 1. Ensure tenant_features has source column
ALTER TABLE public.tenant_features
    ADD COLUMN IF NOT EXISTS source VARCHAR(30) NOT NULL DEFAULT 'CUSTOM';

CREATE INDEX IF NOT EXISTS idx_tenant_features_source
    ON public.tenant_features(source);

-- 2. Update existing 36 modules with category_code, is_core, and sort_order

-- BASE module: lead_management
UPDATE public.module_definitions
SET category_code = 'BASE',
    is_core = TRUE,
    sort_order = 1,
    updated_at = NOW()
WHERE code = 'lead_management';

-- COMMON modules
UPDATE public.module_definitions
SET category_code = 'COMMON',
    is_core = FALSE,
    sort_order = 10,
    updated_at = NOW()
WHERE code IN (
    'contacts_accounts',
    'activities',
    'lead_qualification',
    'opportunity_management',
    'product_catalog',
    'pricing_discounts',
    'sales_pipeline',
    'quotation_management',
    'proposal_management',
    'sales_reports',
    'sales_automation',
    'team_targets',
    'ai_sales_assistant'
);

-- INDUSTRY modules: Field Sales (category_code = INDUSTRY)
UPDATE public.module_definitions
SET category_code = 'INDUSTRY',
    is_core = FALSE,
    sort_order = 20,
    configuration = jsonb_set(
        COALESCE(configuration, '{}'::jsonb),
        '{industries}',
        '["field_sales", "sales", "fmcg"]'::jsonb,
        TRUE
    ),
    updated_at = NOW()
WHERE code = 'field_sales';

-- INDUSTRY modules: Education
UPDATE public.module_definitions
SET category_code = 'INDUSTRY',
    is_core = FALSE,
    sort_order = 30,
    updated_at = NOW()
WHERE code IN (
    'academic_history',
    'academic_year_intake',
    'applications',
    'campus_management',
    'counseling',
    'course_management',
    'enrollment_batch',
    'parent_guardian_management',
    'student_lead_management',
    'student_management'
);

-- INDUSTRY modules: Banking
UPDATE public.module_definitions
SET category_code = 'INDUSTRY',
    is_core = FALSE,
    sort_order = 40,
    updated_at = NOW()
WHERE code IN (
    'account_management',
    'banking_customer_management',
    'banking_product_management',
    'card_management',
    'complaint_management',
    'customer_onboarding',
    'kyc_management',
    'loan_management',
    'product_recommendations',
    'service_requests'
);

-- INDUSTRY modules: Test Module (preserve inactive status and existing tenant assignment)
UPDATE public.module_definitions
SET category_code = 'INDUSTRY',
    is_core = FALSE,
    sort_order = 99,
    configuration = jsonb_set(
        COALESCE(configuration, '{}'::jsonb),
        '{industries}',
        '["software", "technology"]'::jsonb,
        TRUE
    ),
    updated_at = NOW()
WHERE code = 'test_module';

-- 3. Insert Child Feature Definitions under Lead Management and Field Sales
DO $$
DECLARE
    v_lead_id UUID;
    v_field_sales_id UUID;
BEGIN
    SELECT id INTO v_lead_id FROM public.module_definitions WHERE code = 'lead_management';
    SELECT id INTO v_field_sales_id FROM public.module_definitions WHERE code = 'field_sales';

    IF v_lead_id IS NOT NULL THEN
        INSERT INTO public.module_definitions (code, name, description, module_type, category_code, is_core, parent_id, active, sort_order, configuration)
        VALUES
            ('lead_dashboard', 'Lead Dashboard', 'Visual metrics, conversion funnel, and lead summary charts.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 1, '{"parent_code":"lead_management"}'),
            ('lead_sources', 'Lead Sources', 'Tracking and managing incoming lead channels and referral sources.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 2, '{"parent_code":"lead_management"}'),
            ('lead_manual_entry', 'Manual Lead Entry', 'Single and quick manual lead creation form.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 3, '{"parent_code":"lead_management"}'),
            ('lead_calls', 'Calls', 'Call logging, scheduling, and telephonic touchpoint tracking.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 4, '{"parent_code":"lead_management"}'),
            ('lead_followups', 'Follow-ups', 'Follow-up reminders, dates, and response tracking.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 5, '{"parent_code":"lead_management"}'),
            ('lead_notes', 'Notes', 'Internal remarks, rich text notes, and lead interaction history.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 6, '{"parent_code":"lead_management"}'),
            ('lead_tasks', 'Tasks', 'Actionable to-dos and task deadlines linked to leads.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 7, '{"parent_code":"lead_management"}'),
            ('lead_assignment', 'Lead Assignment', 'Automatic round-robin and manual rep lead allocation.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 8, '{"parent_code":"lead_management"}'),
            ('lead_statuses', 'Lead Statuses', 'Configurable lead lifecycle stages and conversion status.', 'common', 'BASE', FALSE, v_lead_id, TRUE, 9, '{"parent_code":"lead_management"}')
        ON CONFLICT (code) DO UPDATE SET
            parent_id = EXCLUDED.parent_id,
            category_code = EXCLUDED.category_code,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            sort_order = EXCLUDED.sort_order;
    END IF;

    IF v_field_sales_id IS NOT NULL THEN
        INSERT INTO public.module_definitions (code, name, description, module_type, category_code, is_core, parent_id, active, sort_order, configuration)
        VALUES
            ('field_sales_gps', 'GPS & Location Tracking', 'Real-time location capture, geo-fencing, and check-in coordinates.', 'industry', 'INDUSTRY', FALSE, v_field_sales_id, TRUE, 1, '{"parent_code":"field_sales","industries":["field_sales","sales","fmcg"]}'),
            ('field_sales_visits', 'Visits', 'Customer site visits, meeting minutes, and outcome logging.', 'industry', 'INDUSTRY', FALSE, v_field_sales_id, TRUE, 2, '{"parent_code":"field_sales","industries":["field_sales","sales","fmcg"]}'),
            ('field_sales_routes', 'Route Planning', 'Optimized multi-stop route plans and territory maps.', 'industry', 'INDUSTRY', FALSE, v_field_sales_id, TRUE, 3, '{"parent_code":"field_sales","industries":["field_sales","sales","fmcg"]}')
        ON CONFLICT (code) DO UPDATE SET
            parent_id = EXCLUDED.parent_id,
            category_code = EXCLUDED.category_code,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            sort_order = EXCLUDED.sort_order;
    END IF;
END $$;

-- 4. Ensure Base core module (Lead Management) is enabled for all active tenants
INSERT INTO public.tenant_features (tenant_id, module_id, feature_code, enabled, source, configuration)
SELECT
    t.tenant_id,
    md.id,
    'lead_management',
    TRUE,
    'PACKAGE',
    '{}'::jsonb
FROM public.tenants t
CROSS JOIN public.module_definitions md
WHERE md.code = 'lead_management'
  AND t.tenant_status = 'ACTIVE'
ON CONFLICT (tenant_id, feature_code)
DO UPDATE SET
    enabled = TRUE,
    module_id = EXCLUDED.module_id;

-- Record migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('018_module_hierarchy_categories_and_features')
ON CONFLICT (migration_name) DO NOTHING;
