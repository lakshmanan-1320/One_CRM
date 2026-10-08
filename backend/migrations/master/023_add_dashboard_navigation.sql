INSERT INTO platform_navigation_menus (
  menu_key,
  menu_label,
  menu_path,
  icon,
  sort_order,
  is_active
)
VALUES ('dashboard', 'Dashboard', '/dashboard', 'dashboard', 0, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  is_active = true;

-- Preserve the dashboard access that delegated platform users previously had
-- implicitly, while making it editable as an explicit grant going forward.
INSERT INTO platform_user_navigation_permissions (
  platform_user_id,
  menu_key,
  submenu_key,
  action_code
)
SELECT DISTINCT p.platform_user_id, 'dashboard', '', 'view'
FROM platform_user_navigation_permissions p
JOIN platform_users u ON u.platform_user_id = p.platform_user_id
WHERE u.role <> 'super_admin'
ON CONFLICT DO NOTHING;
