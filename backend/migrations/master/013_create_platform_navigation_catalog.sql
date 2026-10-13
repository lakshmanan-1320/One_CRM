CREATE TABLE IF NOT EXISTS platform_navigation_menus (
    menu_key VARCHAR(80) PRIMARY KEY,
    menu_label VARCHAR(150) NOT NULL,
    menu_path VARCHAR(255) NOT NULL,
    icon VARCHAR(80) NOT NULL DEFAULT 'modules',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS platform_navigation_submenus (
    menu_key VARCHAR(80) NOT NULL REFERENCES platform_navigation_menus(menu_key) ON DELETE CASCADE,
    submenu_key VARCHAR(100) NOT NULL,
    submenu_label VARCHAR(150) NOT NULL,
    submenu_path VARCHAR(255) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    PRIMARY KEY (menu_key, submenu_key)
);

INSERT INTO platform_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order) VALUES
  ('clients', 'Client Management', '/platform/clients', 'building', 10),
  ('users', 'User Management', '/platform/users', 'users', 20),
  ('departments', 'Departments', '/platform/departments', 'departments', 25),
  ('hierarchy', 'Organization Hierarchy', '/platform/hierarchy', 'hierarchy', 26),
  ('ticket_management', 'Ticket Management', '/platform/tickets', 'ticket_management', 28),
  ('subscription', 'Subscription', '/platform/subscriptions', 'billing', 30),
  ('settings', 'Settings', '/platform/settings/modules', 'settings', 40)
ON CONFLICT (menu_key) DO NOTHING;

INSERT INTO platform_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order) VALUES
  ('clients', 'create_client', 'Create Client', '/platform/clients/create', 10),
  ('clients', 'all_clients', 'All Clients', '/platform/clients', 20),
  ('users', 'create_user', 'Create User', '/platform/users/create', 10),
  ('users', 'roles_permissions', 'Roles and Permissions', '/platform/users', 20),
  ('departments', 'all_departments', 'All Departments', '/platform/departments', 10),
  ('hierarchy', 'hierarchy_tree', 'Hierarchy Tree', '/platform/hierarchy', 10),
  ('ticket_management', 'all_tickets', 'All Tickets', '/platform/tickets', 10),
  ('ticket_management', 'ticket_categories', 'Ticket Categories', '/platform/ticket-categories', 20),
  ('ticket_management', 'sla_policies', 'SLA Policies', '/platform/sla', 30),
  ('subscription', 'all_subscriptions', 'All Subscriptions', '/platform/subscriptions', 10),
  ('subscription', 'create_subscription', 'Create Subscription', '/platform/subscriptions/create', 20),
  ('subscription', 'payments_billing', 'Payments & Billing', '/platform/subscriptions/billing', 30),
  ('settings', 'add_modules', 'Add Modules', '/platform/settings/modules', 10)
ON CONFLICT (menu_key, submenu_key) DO NOTHING;
