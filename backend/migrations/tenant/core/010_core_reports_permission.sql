-- TENANT CORE MIGRATION: 010
-- Domain: Reports & Analytics
-- Adds permission to view tenant reports.

INSERT INTO permissions (
    permission_code,
    module_name,
    action_name,
    description,
    allowed_scopes,
    is_system
)
VALUES (
    'reports.view',
    'reports',
    'view',
    'View tenant reports and analytics',
    '["own", "team", "all"]'::jsonb,
    TRUE
)
ON CONFLICT (permission_code) DO NOTHING;

INSERT INTO schema_migrations (migration_name)
VALUES ('010_core_reports_permission')
ON CONFLICT (migration_name) DO NOTHING;