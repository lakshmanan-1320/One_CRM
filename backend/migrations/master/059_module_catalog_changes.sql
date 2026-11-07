-- MASTER MIGRATION: 059
-- Domain: Module Catalog Reclassification & Deprecations
-- Actions:
--   1. Quotation: Move from COMMON to Sales Operations (INDUSTRY).
--   2. Products and Services & Proposals: Deactivate and mark as LEGACY (hidden from assignment/navigation).
--   3. Lead Management Tasks, Notes, and Calls become optional COMMON sub-features.
--      Standalone Activities modules remain COMMON and unchanged.
--   4. Grandfather active tenants that previously had quotation_management enabled.

-- 1. Move Quotations to Sales Operations
DO $$
DECLARE
  v_sales_op_id UUID;
  v_quotation_id UUID;
BEGIN
  SELECT id INTO v_sales_op_id FROM public.module_definitions WHERE code = 'sales_operations' LIMIT 1;
  SELECT id INTO v_quotation_id FROM public.module_definitions WHERE code = 'quotation_management' LIMIT 1;

  IF v_sales_op_id IS NOT NULL AND v_quotation_id IS NOT NULL THEN
    UPDATE public.module_definitions
    SET parent_id = v_sales_op_id,
        category_code = 'INDUSTRY',
        module_type = 'industry',
        updated_at = NOW()
    WHERE id = v_quotation_id
      AND (parent_id IS DISTINCT FROM v_sales_op_id
        OR category_code IS DISTINCT FROM 'INDUSTRY'
        OR module_type IS DISTINCT FROM 'industry');

    UPDATE public.module_definitions
    SET category_code = 'INDUSTRY',
        module_type = 'industry',
        updated_at = NOW()
    WHERE code = 'quotation_templates' AND parent_id = v_quotation_id
      AND (category_code IS DISTINCT FROM 'INDUSTRY'
        OR module_type IS DISTINCT FROM 'industry');
  END IF;
END $$;

-- 2. Deactivate and hide Products and Services & Proposals
UPDATE public.module_definitions
SET active = false,
    category_code = 'LEGACY',
    updated_at = NOW()
WHERE code IN (
  'product_catalog',
  'product_service_catalog',
  'proposal_management',
  'proposal_templates'
)
  AND (active IS DISTINCT FROM false OR category_code IS DISTINCT FROM 'LEGACY');

-- 3. Make Lead Management sub-features optional.
-- Standalone Activities modules are already COMMON and remain unchanged.
UPDATE public.module_definitions
SET category_code = 'COMMON',
    is_core = false,
    updated_at = NOW()
WHERE code IN ('lead_tasks', 'lead_notes', 'lead_calls')
  AND (category_code IS DISTINCT FROM 'COMMON' OR is_core IS DISTINCT FROM false);

-- 4. Grandfather existing non-sales tenants that previously had quotation_management enabled
-- (Ensures atomic, idempotent preservation during migration runner execution)
INSERT INTO public.tenant_features (tenant_id, module_id, feature_code, enabled, source, configuration)
SELECT
    tf.tenant_id,
    md.id,
    'quotation_management',
    TRUE,
    'GRANDFATHER',
    '{}'::jsonb
FROM public.tenant_features tf
JOIN public.module_definitions md ON md.code = 'quotation_management'
JOIN public.tenants t ON t.tenant_id = tf.tenant_id
WHERE tf.feature_code = 'quotation_management'
  AND tf.enabled = TRUE
  AND t.tenant_status = 'ACTIVE'
  AND LOWER(COALESCE(t.industry_type, '')) NOT LIKE '%sales%'
  AND NOT EXISTS (
    SELECT 1 FROM public.tenant_features existing
    WHERE existing.tenant_id = tf.tenant_id
      AND existing.feature_code = 'quotation_management'
      AND existing.enabled = TRUE
      AND existing.source = 'GRANDFATHER'
  )
ON CONFLICT (tenant_id, feature_code)
DO UPDATE SET
    enabled = TRUE,
    module_id = EXCLUDED.module_id,
    source = 'GRANDFATHER';
