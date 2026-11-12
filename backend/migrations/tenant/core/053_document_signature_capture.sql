ALTER TABLE document_builder_records
  ADD COLUMN IF NOT EXISTS signature_data TEXT,
  ADD COLUMN IF NOT EXISTS signed_by_name VARCHAR(160),
  ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ;

INSERT INTO schema_migrations (migration_name)
VALUES ('053_document_signature_capture')
ON CONFLICT (migration_name) DO NOTHING;
