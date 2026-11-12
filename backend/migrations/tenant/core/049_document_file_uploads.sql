ALTER TABLE document_builder_records
  ADD COLUMN IF NOT EXISTS source_type VARCHAR(20) NOT NULL DEFAULT 'builder',
  ADD COLUMN IF NOT EXISTS original_filename VARCHAR(240),
  ADD COLUMN IF NOT EXISTS mime_type VARCHAR(150),
  ADD COLUMN IF NOT EXISTS file_data BYTEA;

INSERT INTO schema_migrations (migration_name)
VALUES ('049_document_file_uploads')
ON CONFLICT (migration_name) DO NOTHING;
