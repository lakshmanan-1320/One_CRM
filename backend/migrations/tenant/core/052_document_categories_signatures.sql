ALTER TABLE document_builder_records
  ADD COLUMN IF NOT EXISTS category VARCHAR(80) NOT NULL DEFAULT 'Other',
  ADD COLUMN IF NOT EXISTS signature_status VARCHAR(20) NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS expiry_date DATE,
  ADD COLUMN IF NOT EXISTS reminder_days INTEGER NOT NULL DEFAULT 30;

DO $$ BEGIN
  ALTER TABLE document_builder_records
    ADD CONSTRAINT chk_document_signature_status
    CHECK (signature_status IN ('not_required', 'draft', 'sent', 'signed', 'declined'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE document_builder_records
    ADD CONSTRAINT chk_document_reminder_days
    CHECK (reminder_days BETWEEN 0 AND 365);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_documents_expiry
  ON document_builder_records(expiry_date)
  WHERE expiry_date IS NOT NULL AND signature_status <> 'signed';

INSERT INTO schema_migrations (migration_name)
VALUES ('052_document_categories_signatures')
ON CONFLICT (migration_name) DO NOTHING;
