ALTER TABLE document_builder_records
  ADD COLUMN IF NOT EXISTS pages_html JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE document_builder_records
   SET pages_html = jsonb_build_array(body_html)
 WHERE source_type = 'builder'
   AND pages_html = '[]'::jsonb
   AND COALESCE(body_html, '') <> '';

INSERT INTO schema_migrations (migration_name)
VALUES ('050_document_builder_pages')
ON CONFLICT (migration_name) DO NOTHING;
