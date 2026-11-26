-- Store a record visibility scope for each granted menu action.
ALTER TABLE role_navigation_permissions
  ADD COLUMN IF NOT EXISTS scope VARCHAR(30) NOT NULL DEFAULT 'own'
  CHECK (scope IN ('own', 'team', 'all'));

ALTER TABLE client_user_navigation_permissions
  ADD COLUMN IF NOT EXISTS scope VARCHAR(30) NOT NULL DEFAULT 'own'
  CHECK (scope IN ('own', 'team', 'all'));
