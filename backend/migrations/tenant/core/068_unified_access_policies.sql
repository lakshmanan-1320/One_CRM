-- Role defaults and per-user overrides for navigation actions and data scopes.
CREATE TABLE IF NOT EXISTS role_navigation_permissions (
  role_navigation_permission_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES roles(role_id) ON DELETE CASCADE,
  menu_key VARCHAR(100) NOT NULL,
  submenu_key VARCHAR(100),
  action_code VARCHAR(20) NOT NULL CHECK (action_code IN ('view','create','edit','delete')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_role_navigation_permission
  ON role_navigation_permissions(role_id,menu_key,COALESCE(submenu_key,''),action_code);
CREATE INDEX IF NOT EXISTS idx_role_navigation_permissions_role
  ON role_navigation_permissions(role_id);

CREATE TABLE IF NOT EXISTS client_user_navigation_overrides (
  user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS client_user_permission_overrides (
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(permission_id) ON DELETE CASCADE,
  effect VARCHAR(10) NOT NULL CHECK (effect IN ('allow','deny')),
  scope VARCHAR(30) CHECK (scope IS NULL OR scope IN ('own','team','all')),
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id,permission_id)
);
CREATE INDEX IF NOT EXISTS idx_client_user_permission_overrides_user
  ON client_user_permission_overrides(user_id);

INSERT INTO permissions(permission_code,module_name,action_name,description,allowed_scopes,is_system)
VALUES('tasks.assign','tasks','assign','Assign tasks to users within the permitted reporting scope.','["own","team","all"]'::jsonb,true)
ON CONFLICT(permission_code) DO NOTHING;
INSERT INTO permissions(permission_code,module_name,action_name,description,allowed_scopes,is_system)
VALUES('activities.assign','activities','assign','Assign follow-ups and activities within the permitted reporting scope.','["own","team","all"]'::jsonb,true)
ON CONFLICT(permission_code) DO NOTHING;

-- Existing explicit user grants remain explicit overrides after the policy engine ships.
INSERT INTO client_user_navigation_overrides(user_id)
SELECT DISTINCT user_id FROM client_user_navigation_permissions
ON CONFLICT(user_id) DO NOTHING;
