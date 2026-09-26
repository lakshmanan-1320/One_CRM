CREATE TABLE IF NOT EXISTS platform_user_navigation_permissions (
    platform_user_id UUID NOT NULL REFERENCES platform_users(platform_user_id) ON DELETE CASCADE,
    menu_key VARCHAR(80) NOT NULL,
    submenu_key VARCHAR(100) NOT NULL,
    action_code VARCHAR(20) NOT NULL CHECK (action_code IN ('view', 'create', 'edit', 'delete')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (platform_user_id, menu_key, submenu_key, action_code)
);

CREATE INDEX IF NOT EXISTS idx_platform_user_navigation_permissions_user
    ON platform_user_navigation_permissions(platform_user_id);

INSERT INTO platform_user_navigation_permissions(platform_user_id, menu_key, submenu_key, action_code)
SELECT DISTINCT up.platform_user_id,
       pm.route_key,
       CASE
         WHEN pm.route_key = 'clients' AND split_part(pp.permission_code, '.', 2) = 'create' THEN 'create_client'
         WHEN pm.route_key = 'clients' THEN 'all_clients'
         WHEN pm.route_key = 'users' AND split_part(pp.permission_code, '.', 2) = 'create' THEN 'create_user'
         WHEN pm.route_key = 'users' THEN 'roles_permissions'
       END,
       split_part(pp.permission_code, '.', 2)
FROM platform_user_permissions up
JOIN platform_permissions pp ON pp.permission_id = up.permission_id
JOIN platform_modules pm ON pm.module_id = pp.module_id
WHERE pm.route_key IN ('clients', 'users')
ON CONFLICT DO NOTHING;
