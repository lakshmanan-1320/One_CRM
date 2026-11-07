-- ============================================================================
-- Migration 060: Product types, categories per type, and catalogues.
--   1. catalog_item_types: each company defines its own kinds of product
--      (Course, Study Material, Hostel...), each with its own fields, code
--      prefix/numbering and allowed billing types.
--   2. catalog_category_types: a category can be limited to some types.
--   3. catalog_catalogs + catalog_catalog_items: named collections of products
--      (e.g. "Main Campus", "Online Academy") with an optional own price.
--   4. Existing data: the company's current setup becomes its first product
--      type, its items are linked to it, and a "Main" catalogue holds them all.
-- ============================================================================

CREATE TABLE IF NOT EXISTS catalog_item_types (
    type_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type_key          VARCHAR(60) NOT NULL,
    name              VARCHAR(80) NOT NULL,
    plural            VARCHAR(80) NOT NULL,
    code_prefix       VARCHAR(10),
    next_code_number  INTEGER NOT NULL DEFAULT 1,
    field_definitions JSONB NOT NULL DEFAULT '[]',
    -- Billing types this kind of product may use (values); NULL = all of them.
    billing_types     JSONB,
    is_active         BOOLEAN NOT NULL DEFAULT true,
    sort_order        INTEGER NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_item_types_key ON catalog_item_types (type_key);
CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_item_types_name ON catalog_item_types (LOWER(TRIM(name)));

ALTER TABLE catalog_items
  ADD COLUMN IF NOT EXISTS type_id UUID REFERENCES catalog_item_types(type_id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_catalog_items_type ON catalog_items(type_id);

CREATE TABLE IF NOT EXISTS catalog_category_types (
    category_id UUID NOT NULL REFERENCES catalog_categories(category_id) ON DELETE CASCADE,
    type_id     UUID NOT NULL REFERENCES catalog_item_types(type_id) ON DELETE CASCADE,
    PRIMARY KEY (category_id, type_id)
);

CREATE TABLE IF NOT EXISTS catalog_catalogs (
    catalog_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name         VARCHAR(120) NOT NULL,
    description  TEXT,
    is_default   BOOLEAN NOT NULL DEFAULT false,
    is_active    BOOLEAN NOT NULL DEFAULT true,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_catalogs_name ON catalog_catalogs (LOWER(TRIM(name)));
CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_catalogs_default ON catalog_catalogs (is_default) WHERE is_default;

CREATE TABLE IF NOT EXISTS catalog_catalog_items (
    catalog_id  UUID NOT NULL REFERENCES catalog_catalogs(catalog_id) ON DELETE CASCADE,
    item_id     UUID NOT NULL REFERENCES catalog_items(item_id) ON DELETE CASCADE,
    -- This catalogue's own price; NULL = the product's base price.
    price       NUMERIC(18,2) CHECK (price IS NULL OR price >= 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (catalog_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_catalog_catalog_items_item ON catalog_catalog_items(item_id);

-- Existing data
DO $$
DECLARE
    s        RECORD;
    v_type   UUID;
    v_key    TEXT;
    v_main   UUID;
BEGIN
    SELECT * INTO s FROM catalog_settings ORDER BY created_at LIMIT 1;

    IF s.setting_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM catalog_item_types) THEN
        v_key := NULLIF(TRIM(BOTH '_' FROM REGEXP_REPLACE(LOWER(s.item_singular), '[^a-z0-9]+', '_', 'g')), '');
        INSERT INTO catalog_item_types (type_key, name, plural, code_prefix, next_code_number, field_definitions, sort_order)
        VALUES (COALESCE(v_key, 'product'), s.item_singular, s.item_plural,
                s.code_prefix, s.next_code_number, COALESCE(s.field_definitions, '[]'::jsonb), 1)
        RETURNING type_id INTO v_type;

        -- The fields now belong to the type; the shared list starts empty.
        UPDATE catalog_settings SET field_definitions = '[]'::jsonb WHERE setting_id = s.setting_id;
        UPDATE catalog_items SET type_id = v_type, item_type = COALESCE(v_key, 'product') WHERE type_id IS NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM catalog_catalogs) THEN
        INSERT INTO catalog_catalogs (name, description, is_default, sort_order)
        VALUES ('Main', 'All products', true, 1)
        RETURNING catalog_id INTO v_main;
        INSERT INTO catalog_catalog_items (catalog_id, item_id)
        SELECT v_main, item_id FROM catalog_items WHERE status <> 'archived'
        ON CONFLICT DO NOTHING;
    END IF;
END $$;

INSERT INTO schema_migrations (migration_name)
VALUES ('060_catalog_types_and_catalogs')
ON CONFLICT (migration_name) DO NOTHING;
