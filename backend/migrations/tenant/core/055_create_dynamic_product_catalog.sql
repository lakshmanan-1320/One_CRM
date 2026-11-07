-- ============================================================================
-- Migration 055: Create Dynamic Product & Service Catalogue
-- Description:
--   1. Creates `catalog_settings` for dynamic terminology, currency, and custom field definitions.
--   2. Creates `catalog_categories` for hierarchical product categorization.
--   3. Creates `catalog_items` as the unified polymorphic product/service entity.
--   4. Creates `lead_catalog_items` as the plug-and-play join table for Leads/Deals.
--   5. Safely migrates existing Education `courses` into `catalog_items` with identical UUIDs.
--   6. Seeds default industry/tenant catalogue settings and categories.
-- ============================================================================

-- 1. `catalog_settings`
CREATE TABLE IF NOT EXISTS catalog_settings (
    setting_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_singular      VARCHAR(80) NOT NULL DEFAULT 'Product',
    item_plural        VARCHAR(80) NOT NULL DEFAULT 'Products',
    currency           VARCHAR(10) NOT NULL DEFAULT 'INR',
    field_definitions  JSONB NOT NULL DEFAULT '[]',
    allow_categories   BOOLEAN NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. `catalog_categories`
CREATE TABLE IF NOT EXISTS catalog_categories (
    category_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id    UUID REFERENCES catalog_categories(category_id) ON DELETE CASCADE,
    name         VARCHAR(160) NOT NULL,
    code         VARCHAR(100),
    description  TEXT,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    is_active    BOOLEAN NOT NULL DEFAULT true,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_cat_parent ON catalog_categories(parent_id);
CREATE INDEX IF NOT EXISTS idx_catalog_cat_active ON catalog_categories(is_active);

-- 3. `catalog_items`
CREATE TABLE IF NOT EXISTS catalog_items (
    item_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id    UUID REFERENCES catalog_categories(category_id) ON DELETE SET NULL,
    name           VARCHAR(250) NOT NULL,
    code           VARCHAR(100) UNIQUE,
    item_type      VARCHAR(60) NOT NULL DEFAULT 'product',
    description    TEXT,
    base_price     NUMERIC(18,2) NOT NULL DEFAULT 0,
    currency       VARCHAR(10) NOT NULL DEFAULT 'INR',
    tax_rate       NUMERIC(5,2) NOT NULL DEFAULT 0,
    billing_type   VARCHAR(60) NOT NULL DEFAULT 'one_time',
    status         VARCHAR(40) NOT NULL DEFAULT 'active',
    custom_fields  JSONB NOT NULL DEFAULT '{}',
    metadata       JSONB NOT NULL DEFAULT '{}',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_cat ON catalog_items(category_id);
CREATE INDEX IF NOT EXISTS idx_catalog_items_status ON catalog_items(status);
CREATE INDEX IF NOT EXISTS idx_catalog_items_name ON catalog_items(LOWER(name));
CREATE INDEX IF NOT EXISTS idx_catalog_items_custom_gin ON catalog_items USING GIN (custom_fields);

-- 4. `lead_catalog_items` (Plug & Play Bridge with Leads)
CREATE TABLE IF NOT EXISTS lead_catalog_items (
    link_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id        UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
    item_id        UUID NOT NULL REFERENCES catalog_items(item_id) ON DELETE CASCADE,
    quantity       INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    quoted_price   NUMERIC(18,2),
    notes          TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (lead_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_lead_cat_lead ON lead_catalog_items(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_cat_item ON lead_catalog_items(item_id);

-- 5. Safe Migration & Seeding Logic
DO $$
DECLARE
    v_has_courses BOOLEAN;
    v_cat_count INTEGER;
BEGIN
    -- Check if courses table exists in this tenant DB
    SELECT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'courses'
    ) INTO v_has_courses;

    -- If courses exist, migrate them into catalog_items with exact matching UUIDs
    IF v_has_courses THEN
        INSERT INTO catalog_items (item_id, name, code, description, item_type, custom_fields, created_at, updated_at)
        SELECT 
            course_id, 
            name, 
            COALESCE(code, 'CRS-' || SUBSTRING(course_id::text, 1, 8)), 
            description, 
            'course', 
            COALESCE(custom_fields, '{}'::jsonb), 
            created_at, 
            updated_at
        FROM courses
        ON CONFLICT (item_id) DO NOTHING;
    END IF;

    -- Seed initial catalog_settings if empty
    IF NOT EXISTS (SELECT 1 FROM catalog_settings) THEN
        IF v_has_courses THEN
            -- Education Defaults
            INSERT INTO catalog_settings (
                item_singular,
                item_plural,
                currency,
                field_definitions
            ) VALUES (
                'Course',
                'Courses',
                'INR',
                '[
                    {"key": "duration", "label": "Duration", "type": "text", "required": true, "show_in_table": true, "placeholder": "e.g. 2 Years / 4 Semesters", "order": 1},
                    {"key": "delivery_mode", "label": "Delivery Mode", "type": "select", "required": true, "show_in_table": true, "options": ["On-Campus", "Online", "Hybrid"], "order": 2},
                    {"key": "intake", "label": "Intake Batch", "type": "select", "required": false, "show_in_table": true, "options": ["Spring", "Fall", "Summer", "Rolling"], "order": 3},
                    {"key": "seats", "label": "Seats / Capacity", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 60", "order": 4},
                    {"key": "accreditation", "label": "Accreditation", "type": "text", "required": false, "show_in_table": false, "placeholder": "e.g. AICTE / UGC / ABET", "order": 5}
                ]'::jsonb
            );
        ELSE
            -- General Commerce Defaults
            INSERT INTO catalog_settings (
                item_singular,
                item_plural,
                currency,
                field_definitions
            ) VALUES (
                'Product / Service',
                'Products & Services',
                'INR',
                '[
                    {"key": "sku", "label": "SKU / Code", "type": "text", "required": false, "show_in_table": true, "placeholder": "e.g. SKU-001", "order": 1},
                    {"key": "unit", "label": "Unit", "type": "select", "required": false, "show_in_table": true, "options": ["Piece", "Box", "Kg", "Litre", "Hour", "Unit"], "order": 2},
                    {"key": "brand", "label": "Brand / Manufacturer", "type": "text", "required": false, "show_in_table": false, "placeholder": "e.g. Brand Name", "order": 3}
                ]'::jsonb
            );
        END IF;
    END IF;

    -- Seed initial default categories if empty
    SELECT COUNT(*) INTO v_cat_count FROM catalog_categories;
    IF v_cat_count = 0 THEN
        IF v_has_courses THEN
            INSERT INTO catalog_categories (name, code, sort_order) VALUES
                ('Undergraduate Programs', 'ug_programs', 1),
                ('Postgraduate Programs', 'pg_programs', 2),
                ('Certifications & Diplomas', 'certifications', 3),
                ('Executive Education', 'executive_edu', 4),
                ('Short Courses', 'short_courses', 5)
            ON CONFLICT DO NOTHING;
        ELSE
            INSERT INTO catalog_categories (name, code, sort_order) VALUES
                ('General Products', 'general_products', 1),
                ('Professional Services', 'services', 2),
                ('Subscriptions', 'subscriptions', 3),
                ('Hardware & Equipment', 'hardware', 4)
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;
END $$;

-- 6. Register Migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('055_create_dynamic_product_catalog')
ON CONFLICT (migration_name) DO NOTHING;

