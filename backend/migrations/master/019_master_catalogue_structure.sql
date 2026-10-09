-- ============================================================================
-- Migration 019: Master Catalogue Structure Reconciliation
--
-- Reconciles Master Catalogue into BASE / COMMON / INDUSTRY:
-- 1. BASE: ONLY lead_management (core container) + its granular sub-features
-- 2. COMMON: contacts_accounts, activities, opportunities, proposals, quotations, etc.
-- 3. INDUSTRY: Education, BFSI/Banking, Field Sales (with GPS, Visits, Routes)
-- 4. test_module: isolated, inactive, unassigned from production IT catalogue
--
-- Guarantees:
-- - No tenant_features records modified or automatically created
-- - Existing module UUIDs and codes 100% preserved
-- - Atomic transaction with verification assertions
-- ============================================================================

-- Some older master databases were provisioned without this placeholder.
-- Create it only when absent so the catalogue reconciliation and the later
-- legacy-module migration see the same expected catalogue shape.
INSERT INTO public.module_definitions (
  code, name, description, module_type, category_code, is_core,
  active, parent_id, sort_order, configuration
)
VALUES (
  'test_module', 'Test Module', 'Inactive placeholder module for catalogue testing.',
  'industry', 'INDUSTRY', FALSE, FALSE, NULL, 99,
  '{"industries":["software","technology"]}'::jsonb
)
ON CONFLICT (code) DO NOTHING;

DO $$
DECLARE
  v_missing TEXT[];
BEGIN
  -- 1. Assertion Check: Abort transaction immediately if any expected module is missing
  SELECT ARRAY_AGG(c) INTO v_missing
  FROM UNNEST(ARRAY[
    'lead_management',
    'lead_dashboard', 'lead_sources', 'lead_manual_entry', 'lead_calls',
    'lead_followups', 'lead_notes', 'lead_tasks', 'lead_assignment', 'lead_statuses',
    'contacts_accounts', 'activities',
    'field_sales', 'field_sales_gps', 'field_sales_visits', 'field_sales_routes',
    'test_module'
  ]) AS c
  WHERE c NOT IN (SELECT code FROM module_definitions);

  IF v_missing IS NOT NULL AND ARRAY_LENGTH(v_missing, 1) > 0 THEN
    RAISE EXCEPTION 'Catalogue reconciliation aborted. Missing expected modules: %', v_missing;
  END IF;
END $$;

-- 2. BASE: lead_management is core container
UPDATE module_definitions
SET category_code = 'BASE',
    is_core = true,
    active = true,
    updated_at = NOW()
WHERE code = 'lead_management';

-- Ensure all lead sub-features are BASE and linked to lead_management parent
UPDATE module_definitions
SET category_code = 'BASE',
    parent_id = (SELECT id FROM module_definitions WHERE code = 'lead_management'),
    active = true,
    updated_at = NOW()
WHERE code IN (
  'lead_dashboard', 'lead_sources', 'lead_manual_entry', 'lead_calls',
  'lead_followups', 'lead_notes', 'lead_tasks', 'lead_assignment', 'lead_statuses'
);

-- 3. COMMON: contacts_accounts and activities are COMMON modules
UPDATE module_definitions
SET category_code = 'COMMON',
    updated_at = NOW()
WHERE code IN ('contacts_accounts', 'activities');

-- 4. Field Sales hierarchy and display names
UPDATE module_definitions
SET category_code = 'INDUSTRY',
    parent_id = NULL,
    active = true,
    updated_at = NOW()
WHERE code = 'field_sales';

UPDATE module_definitions
SET category_code = 'INDUSTRY',
    parent_id = (SELECT id FROM module_definitions WHERE code = 'field_sales'),
    name = 'GPS & Location Tracking',
    active = true,
    updated_at = NOW()
WHERE code = 'field_sales_gps';

UPDATE module_definitions
SET category_code = 'INDUSTRY',
    parent_id = (SELECT id FROM module_definitions WHERE code = 'field_sales'),
    name = 'Visits / Check-in',
    active = true,
    updated_at = NOW()
WHERE code = 'field_sales_visits';

UPDATE module_definitions
SET category_code = 'INDUSTRY',
    parent_id = (SELECT id FROM module_definitions WHERE code = 'field_sales'),
    name = 'Route & Beat Planning',
    active = true,
    updated_at = NOW()
WHERE code = 'field_sales_routes';

-- 5. Isolated test_module: inactive, parent_id NULL, unassigned from production IT catalogue
UPDATE module_definitions
SET active = false,
    parent_id = NULL,
    category_code = 'INDUSTRY',
    updated_at = NOW()
WHERE code = 'test_module';
