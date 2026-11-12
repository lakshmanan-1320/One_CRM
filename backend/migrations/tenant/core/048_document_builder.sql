CREATE TABLE IF NOT EXISTS document_builder_records (
  document_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(240) NOT NULL,
  template_key VARCHAR(80) NOT NULL DEFAULT 'professional',
  header_html TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  footer_html TEXT NOT NULL DEFAULT '',
  style JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_builder_records_updated
  ON document_builder_records(updated_at DESC);

DROP TRIGGER IF EXISTS trg_document_builder_records_updated_at ON document_builder_records;
CREATE TRIGGER trg_document_builder_records_updated_at
  BEFORE UPDATE ON document_builder_records
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active)
VALUES ('documents', 'Documents', '/module/documents', 'file-text', 50, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active) VALUES
  ('documents', 'all-documents', 'All Documents', '/module/documents', 1, true),
  ('documents', 'document-builder', 'Document Builder', '/module/documents/builder', 2, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO schema_migrations (migration_name)
VALUES ('048_document_builder')
ON CONFLICT (migration_name) DO NOTHING;
