-- Migration 047: Lead Form Customization
-- Additive and idempotent: enables customizable manual lead form schema with locked fixed system fields.

-- 1. Extend field_definitions for system and fixed field locking
ALTER TABLE field_definitions
    ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS is_fixed BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS placeholder VARCHAR(255),
    ADD COLUMN IF NOT EXISTS help_text TEXT;

-- 2. Seed standard lead form fields for entity_type = 'leads'
INSERT INTO field_definitions (
    module_code, entity_type, field_key, label, field_type,
    required, is_system, is_fixed, display_order, active, placeholder, options
) VALUES
    ('leads', 'leads', 'name', 'Lead Name', 'text', true, true, true, 1, true, 'Enter full name or company contact', '[]'::jsonb),
    ('leads', 'leads', 'email', 'Email Address', 'text', false, true, true, 2, true, 'prospect@example.com', '[]'::jsonb),
    ('leads', 'leads', 'phone', 'Phone Number', 'text', false, true, true, 3, true, '+1 555-0100', '[]'::jsonb),
    ('leads', 'leads', 'business_type', 'Business Type', 'select', true, true, false, 4, true, 'Select B2B or B2C', '[{"label": "B2C", "value": "B2C"}, {"label": "B2B", "value": "B2B"}]'::jsonb),
    ('leads', 'leads', 'company_name', 'Company Name', 'text', false, true, false, 5, true, 'Acme Corporation', '[]'::jsonb),
    ('leads', 'leads', 'job_title', 'Job Title', 'text', false, true, false, 6, true, 'Procurement Manager', '[]'::jsonb),
    ('leads', 'leads', 'source_id', 'Lead Source', 'select', false, true, false, 7, true, 'Select source', '[]'::jsonb),
    ('leads', 'leads', 'notes', 'Notes', 'textarea', false, true, false, 8, true, 'Additional notes about the prospect', '[]'::jsonb)
ON CONFLICT (entity_type, field_key) DO UPDATE SET
    is_system = EXCLUDED.is_system,
    is_fixed = EXCLUDED.is_fixed,
    placeholder = COALESCE(field_definitions.placeholder, EXCLUDED.placeholder);

-- 3. Seed permission: leads.manage_form
INSERT INTO permissions (permission_code, module_name, action_name, is_system)
VALUES ('leads.manage_form', 'leads', 'manage_form', true)
ON CONFLICT (permission_code) DO NOTHING;

-- Grant leads.manage_form to client_admin (all)
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin' AND p.permission_code = 'leads.manage_form'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 4. Record migration
INSERT INTO schema_migrations (migration_name)
VALUES ('047_create_lead_form_customization')
ON CONFLICT (migration_name) DO NOTHING;
