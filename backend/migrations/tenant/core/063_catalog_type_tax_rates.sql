-- ============================================================================
-- Migration 063: Tax rates per product type.
-- Like billing types, each product type can allow only some of the company's
-- tax rates (e.g. books: GST 5%). NULL = all tax rates (the default).
-- ============================================================================

ALTER TABLE catalog_item_types
  ADD COLUMN IF NOT EXISTS tax_rates JSONB;

INSERT INTO schema_migrations (migration_name) VALUES ('063_catalog_type_tax_rates')
  ON CONFLICT (migration_name) DO NOTHING;
