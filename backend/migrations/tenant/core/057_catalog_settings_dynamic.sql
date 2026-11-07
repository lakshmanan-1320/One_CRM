-- ============================================================================
-- Migration 057: Fully dynamic catalogue settings
--   1. Billing types, tax rates and item-code numbering live in the company's
--      catalogue settings instead of the code.
--   2. Dropdown options become { value, label, active }.
--   3. defaults_applied_at: when the industry defaults were copied in. Left
--      empty here so the app fills billing types, tax rates and (if there are
--      none) categories from the company's industry the next time it loads.
-- ============================================================================

ALTER TABLE catalog_settings
  ADD COLUMN IF NOT EXISTS billing_types       JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS tax_rates           JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS code_prefix         VARCHAR(10),
  ADD COLUMN IF NOT EXISTS next_code_number    INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS industry_key        VARCHAR(80),
  ADD COLUMN IF NOT EXISTS defaults_applied_at TIMESTAMPTZ;

-- Plain-text options -> { value, label, active } (value = the original text,
-- so items that already use an option keep working).
UPDATE catalog_settings s
   SET field_definitions = (
     SELECT COALESCE(jsonb_agg(
              CASE WHEN jsonb_typeof(f->'options') = 'array' THEN
                f || jsonb_build_object('options', (
                  SELECT COALESCE(jsonb_agg(
                           CASE WHEN jsonb_typeof(o) = 'string'
                                THEN jsonb_build_object('value', o #>> '{}', 'label', o #>> '{}', 'active', true)
                                ELSE o END
                           ORDER BY oi), '[]'::jsonb)
                    FROM jsonb_array_elements(f->'options') WITH ORDINALITY AS opt(o, oi)))
              ELSE f END
              ORDER BY fi), '[]'::jsonb)
       FROM jsonb_array_elements(s.field_definitions) WITH ORDINALITY AS fd(f, fi))
 WHERE jsonb_typeof(s.field_definitions) = 'array'
   AND jsonb_array_length(s.field_definitions) > 0;

-- Item codes: start numbering after the items that already exist.
UPDATE catalog_settings
   SET next_code_number = GREATEST(next_code_number, (SELECT COUNT(*) + 1 FROM catalog_items));

CREATE INDEX IF NOT EXISTS idx_catalog_cat_sort ON catalog_categories(parent_id, sort_order);

INSERT INTO schema_migrations (migration_name)
VALUES ('057_catalog_settings_dynamic')
ON CONFLICT (migration_name) DO NOTHING;
