-- TENANT CORE MIGRATION: 053
-- Domain: Lead Management Features (Soft Delete, Recycle Bin, Next Follow-up, Permissions)

-- 1. Soft Delete & Follow-up Columns on leads
ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deleted_by UUID DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS next_followup_at TIMESTAMPTZ DEFAULT NULL;

-- Partial index for active leads
CREATE INDEX IF NOT EXISTS idx_leads_active ON leads (owner_user_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_leads_deleted ON leads (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leads_next_followup ON leads (next_followup_at) WHERE deleted_at IS NULL AND next_followup_at IS NOT NULL;

-- 2. Add new permissions for Leads Module
INSERT INTO permissions (permission_code, module_name, action_name, is_system)
VALUES
  ('leads.export', 'leads', 'export', true),
  ('leads.recycle_bin', 'leads', 'recycle_bin', true),
  ('leads.restore', 'leads', 'restore', true)
ON CONFLICT (permission_code) DO NOTHING;

-- 3. Grant permissions to client_admin and manager
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin'
  AND p.permission_code IN ('leads.export', 'leads.recycle_bin', 'leads.restore')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'team'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'manager'
  AND p.permission_code = 'leads.export'
ON CONFLICT (role_id, permission_id) DO NOTHING;
