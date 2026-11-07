-- backend/migrations/master/065_catalog_defaults_item_types.sql
--
-- Industry defaults now describe product types (each with its own fields,
-- code prefix and allowed billing types) instead of one fixed item name.
-- The current single setup of each industry becomes its first product type;
-- field_definitions is kept for fields shared by every type (starts empty).

ALTER TABLE industry_catalog_templates
  ADD COLUMN IF NOT EXISTS item_types JSONB NOT NULL DEFAULT '[]';

UPDATE industry_catalog_templates
   SET item_types = jsonb_build_array(jsonb_build_object(
         'key', COALESCE(NULLIF(TRIM(BOTH '_' FROM REGEXP_REPLACE(LOWER(item_singular), '[^a-z0-9]+', '_', 'g')), ''), 'product'),
         'name', item_singular,
         'plural', item_plural,
         'code_prefix', code_prefix,
         'field_definitions', field_definitions,
         'billing_types', NULL,
         'active', true
       )),
       field_definitions = '[]'::jsonb
 WHERE item_types = '[]'::jsonb;
