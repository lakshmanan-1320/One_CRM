-- ============================================================================
-- Migration 059: One category name per level.
--   1. Merges categories that were added twice with the same name under the
--      same parent: items and sub-categories move to the oldest copy, then the
--      extra copies are deleted. Nothing is lost.
--   2. A unique index stops it from happening again.
-- ============================================================================

DO $$
DECLARE
    dup RECORD;
BEGIN
    FOR dup IN
        SELECT c.category_id AS extra_id, k.keep_id
          FROM catalog_categories c
          JOIN (
                SELECT DISTINCT ON (COALESCE(parent_id::text, ''), LOWER(TRIM(name)))
                       category_id AS keep_id, parent_id, LOWER(TRIM(name)) AS lname
                  FROM catalog_categories
                 ORDER BY COALESCE(parent_id::text, ''), LOWER(TRIM(name)), created_at, category_id
               ) k
            ON k.parent_id IS NOT DISTINCT FROM c.parent_id
           AND k.lname = LOWER(TRIM(c.name))
         WHERE c.category_id <> k.keep_id
    LOOP
        UPDATE catalog_items      SET category_id = dup.keep_id WHERE category_id = dup.extra_id;
        UPDATE catalog_categories SET parent_id   = dup.keep_id WHERE parent_id   = dup.extra_id;
        DELETE FROM catalog_categories WHERE category_id = dup.extra_id;
    END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_category_name_per_parent
    ON catalog_categories (COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), LOWER(TRIM(name)));

INSERT INTO schema_migrations (migration_name)
VALUES ('059_catalog_unique_category_names')
ON CONFLICT (migration_name) DO NOTHING;
