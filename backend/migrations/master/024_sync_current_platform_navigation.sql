INSERT INTO platform_navigation_menus (
  menu_key, menu_label, menu_path, icon, sort_order, is_active
)
VALUES
  ('dashboard', 'Dashboard', '/dashboard', 'dashboard', 0, true),
  ('clients', 'Client Management', '/platform/clients', 'building', 10, true),
  ('users', 'User Management', '/platform/users', 'users', 20, true),
  ('departments', 'Departments', '/platform/departments', 'departments', 25, true),
  ('ticket_management', 'Ticket Management', '/platform/tickets', 'ticket_management', 28, true),
  ('subscription', 'Subscription', '/platform/subscriptions', 'billing', 30, true),
  ('modules', 'Module Management', '/platform/modules', 'modules', 35, true),
  ('audit-logs', 'Audit Logs', '/platform/audit-logs', 'file-text', 40, true),
  ('settings', 'System Settings', '/platform/settings', 'settings', 45, true),
  ('reports', 'Reports & Analytics', '/platform/reports', 'chart-no-axes-column', 50, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

DELETE FROM platform_navigation_menus
WHERE menu_key NOT IN (
  'dashboard',
  'clients',
  'users',
  'departments',
  'ticket_management',
  'subscription',
  'modules',
  'audit-logs',
  'settings',
  'reports',
  'hierarchy',
  'shifts'
);

DELETE FROM platform_navigation_submenus
WHERE (menu_key, submenu_key) NOT IN (
  ('clients', 'create_client'),
  ('clients', 'all_clients'),
  ('users', 'create_user'),
  ('departments', 'all_departments'),
  ('ticket_management', 'all_tickets'),
  ('ticket_management', 'ticket_categories'),
  ('ticket_management', 'sla_policies'),
  ('subscription', 'all_subscriptions'),
  ('subscription', 'create_subscription'),
  ('subscription', 'payments_billing'),
  ('modules', 'module_library'),
  ('modules', 'module_assignment'),
  ('audit-logs', 'audit_logs'),
  ('settings', 'system_settings'),
  ('reports', 'reports_analytics'),
    ('hierarchy', 'hierarchy_tree'),
  ('hierarchy', 'role_hierarchy'),
  ('shifts', 'all_shifts'),
  ('users', 'roles_permissions')
);

INSERT INTO platform_navigation_submenus (
  menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active
)
VALUES
  ('clients', 'create_client', 'Create Client', '/platform/clients/create', 10, true),
  ('clients', 'all_clients', 'All Clients', '/platform/clients', 20, true),
  ('users', 'create_user', 'Create User', '/platform/users/create', 10, true),
  ('departments', 'all_departments', 'All Departments', '/platform/departments', 10, true),
  ('ticket_management', 'all_tickets', 'All Tickets', '/platform/tickets', 10, true),
  ('ticket_management', 'ticket_categories', 'Ticket Categories', '/platform/ticket-categories', 20, true),
  ('ticket_management', 'sla_policies', 'SLA Policies', '/platform/sla', 30, true),
  ('subscription', 'all_subscriptions', 'All Subscriptions', '/platform/subscriptions', 10, true),
  ('subscription', 'create_subscription', 'Create Subscription', '/platform/subscriptions/create', 20, true),
  ('subscription', 'payments_billing', 'Payments & Billing', '/platform/subscriptions/billing', 30, true),
  ('modules', 'module_library', 'Module Library', '/platform/modules', 10, true),
  ('modules', 'module_assignment', 'Module Assignment', '/platform/modules', 20, true),
  ('audit-logs', 'audit_logs', 'Audit Logs', '/platform/audit-logs', 10, true),
  ('settings', 'system_settings', 'System Settings', '/platform/settings', 10, true),
  ('reports', 'reports_analytics', 'Reports & Analytics', '/platform/reports', 10, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- Dashboard is a standalone menu. Keep existing dashboard grants as direct
-- menu grants with an empty submenu key; do not create a submenu catalog row.
INSERT INTO platform_user_navigation_permissions (
  platform_user_id, menu_key, submenu_key, action_code
)
SELECT platform_user_id, 'dashboard', '', action_code
FROM platform_user_navigation_permissions
WHERE menu_key = 'dashboard' AND submenu_key = 'dashboard'
ON CONFLICT DO NOTHING;

DELETE FROM platform_user_navigation_permissions
WHERE menu_key = 'dashboard' AND submenu_key <> '';

DELETE FROM platform_user_navigation_permissions p
WHERE NOT EXISTS (
  SELECT 1 FROM platform_navigation_menus m
  WHERE m.menu_key = p.menu_key AND m.is_active
)
OR (
  p.menu_key <> 'dashboard'
  AND NOT EXISTS (
    SELECT 1 FROM platform_navigation_submenus s
    WHERE s.menu_key = p.menu_key
      AND s.submenu_key = p.submenu_key
      AND s.is_active
  )
);
