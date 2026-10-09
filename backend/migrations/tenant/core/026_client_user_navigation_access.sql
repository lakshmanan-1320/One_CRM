CREATE TABLE IF NOT EXISTS client_navigation_menus (
  menu_key VARCHAR(100) PRIMARY KEY,
  menu_label VARCHAR(150) NOT NULL,
  menu_path VARCHAR(255) NOT NULL,
  icon VARCHAR(80) NOT NULL DEFAULT 'modules',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS client_navigation_submenus (
  menu_key VARCHAR(100) NOT NULL REFERENCES client_navigation_menus(menu_key) ON DELETE CASCADE,
  submenu_key VARCHAR(100) NOT NULL,
  submenu_label VARCHAR(150) NOT NULL,
  submenu_path VARCHAR(255) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (menu_key, submenu_key)
);

CREATE TABLE IF NOT EXISTS client_user_navigation_permissions (
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  menu_key VARCHAR(100) NOT NULL,
  submenu_key VARCHAR(100) NOT NULL,
  action_code VARCHAR(20) NOT NULL CHECK (action_code IN ('view', 'create', 'edit', 'delete')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, menu_key, submenu_key, action_code),
  FOREIGN KEY (menu_key, submenu_key)
    REFERENCES client_navigation_submenus(menu_key, submenu_key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_client_user_navigation_permissions_user
  ON client_user_navigation_permissions(user_id);

INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order) VALUES
  ('dashboard', 'Dashboard', '/', 'dashboard', 0),
  ('users', 'User Management', '/module/users/add', 'users', 20),
  ('support', 'Support Tickets', '/support/tickets', 'support', 30)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label, menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order) VALUES
  ('users', 'add-users', 'Add Users', '/module/users/add', 1),
  ('users', 'create-hierarchy', 'Create hierarchy', '/module/users/roles', 2),
  ('support', 'all-tickets', 'All Tickets', '/support/tickets', 1),
  ('support', 'create-ticket', 'Create Ticket', '/support/tickets/create', 2)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label, submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order;