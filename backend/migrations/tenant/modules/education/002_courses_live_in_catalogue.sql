-- ============================================================================
-- EDUCATION MODULE MIGRATION 002: courses live only in the catalogue.
--
-- Courses are products of the "Course" type in catalog_items (see core
-- migrations 055 / 060). This retires the old `courses` table:
--   1. Any course not yet in the catalogue is copied in (same id), as a Course.
--   2. Tables that pointed at courses (batches, applications, fee_structures)
--      now point at catalog_items with the same ON DELETE rule.
--   3. The old `courses` table is dropped.
-- Runs after 001 (which creates `courses`), so a new Education company never
-- keeps the old table.
-- ============================================================================

DO $$
DECLARE
    v_course_type UUID;
    fk RECORD;
    v_def TEXT;
BEGIN
    IF to_regclass('public.courses') IS NULL THEN
        RETURN;
    END IF;

    -- 1. Copy courses that are not in the catalogue yet.
    SELECT type_id INTO v_course_type FROM catalog_item_types WHERE type_key = 'course' LIMIT 1;
    INSERT INTO catalog_items (item_id, name, code, description, item_type, type_id, currency, custom_fields, created_at, updated_at)
    SELECT c.course_id,
           c.name,
           COALESCE(NULLIF(c.code, ''), 'CRS-' || SUBSTRING(c.course_id::text, 1, 8)),
           c.description,
           'course',
           v_course_type,
           COALESCE((SELECT currency FROM catalog_settings ORDER BY created_at LIMIT 1), 'INR'),
           COALESCE(c.custom_fields, '{}'::jsonb),
           c.created_at,
           c.updated_at
      FROM courses c
     WHERE NOT EXISTS (SELECT 1 FROM catalog_items i WHERE i.item_id = c.course_id)
    ON CONFLICT DO NOTHING;

    -- 2. Point every foreign key at catalog_items instead of courses.
    FOR fk IN
        SELECT conrelid::regclass AS tbl, conname, pg_get_constraintdef(oid) AS def
          FROM pg_constraint
         WHERE contype = 'f' AND confrelid = 'public.courses'::regclass
    LOOP
        v_def := regexp_replace(fk.def, 'REFERENCES\s+(public\.)?courses\s*\(\s*course_id\s*\)', 'REFERENCES catalog_items(item_id)');
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.tbl, fk.conname);
        EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', fk.tbl, fk.conname, v_def);
    END LOOP;

    -- 3. Retire the old table.
    DROP TABLE courses;
END $$;

INSERT INTO schema_migrations (migration_name) VALUES ('education/002_courses_live_in_catalogue')
  ON CONFLICT (migration_name) DO NOTHING;
