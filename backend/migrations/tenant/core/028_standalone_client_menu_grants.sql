ALTER TABLE client_user_navigation_permissions
  DROP CONSTRAINT IF EXISTS client_user_navigation_permissions_pkey;

ALTER TABLE client_user_navigation_permissions
  DROP CONSTRAINT IF EXISTS client_user_navigation_permissions_menu_key_submenu_key_fkey;

ALTER TABLE client_user_navigation_permissions
  ALTER COLUMN submenu_key DROP NOT NULL;

ALTER TABLE client_user_navigation_permissions
  ADD CONSTRAINT client_user_navigation_permissions_menu_key_submenu_key_fkey
  FOREIGN KEY (menu_key, submenu_key)
  REFERENCES client_navigation_submenus(menu_key, submenu_key)
  ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_user_navigation_permissions_unique
  ON client_user_navigation_permissions (
    user_id,
    menu_key,
    COALESCE(submenu_key, ''),
    action_code
  );
