ALTER TABLE document_builder_records
  ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(160),
  ADD COLUMN IF NOT EXISTS created_by_role VARCHAR(120);

UPDATE document_builder_records d
   SET created_by_name = u.user_name,
       created_by_role = COALESCE(r.role_name, r.role_code)
  FROM users u
  LEFT JOIN roles r ON r.role_id = u.role_id
 WHERE d.created_by = u.user_id
   AND (d.created_by_name IS NULL OR d.created_by_role IS NULL);

INSERT INTO schema_migrations (migration_name)
VALUES ('051_document_creator_role')
ON CONFLICT (migration_name) DO NOTHING;
