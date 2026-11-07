-- ============================================================================
-- Migration 058: Billing type comes from each company's catalogue settings.
-- A company that uses no billing types can leave it empty, so the column no
-- longer has a fixed default.
-- ============================================================================

ALTER TABLE catalog_items ALTER COLUMN billing_type DROP NOT NULL;
ALTER TABLE catalog_items ALTER COLUMN billing_type DROP DEFAULT;

INSERT INTO schema_migrations (migration_name)
VALUES ('058_catalog_billing_type_optional')
ON CONFLICT (migration_name) DO NOTHING;
