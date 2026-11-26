-- Expand page data visibility scopes and centralize user/role hierarchy lookup.
DO $$
DECLARE constraint_row RECORD;
BEGIN
  FOR constraint_row IN
    SELECT conname, conrelid::regclass AS table_name
      FROM pg_constraint
     WHERE contype = 'c'
       AND conrelid IN (
         'role_permissions'::regclass,
         'role_navigation_permissions'::regclass,
         'client_user_navigation_permissions'::regclass,
         'client_user_permission_overrides'::regclass
       )
       AND pg_get_constraintdef(oid) ILIKE '%scope%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', constraint_row.table_name, constraint_row.conname);
  END LOOP;
END $$;

ALTER TABLE role_permissions
  ADD CONSTRAINT role_permissions_scope_check
  CHECK (scope IN ('own', 'direct_reports', 'team', 'role_tree', 'all'));
ALTER TABLE role_navigation_permissions
  ADD CONSTRAINT role_navigation_permissions_scope_check
  CHECK (scope IN ('own', 'direct_reports', 'team', 'role_tree', 'all'));
ALTER TABLE client_user_navigation_permissions
  ADD CONSTRAINT client_user_navigation_permissions_scope_check
  CHECK (scope IN ('own', 'direct_reports', 'team', 'role_tree', 'all'));
ALTER TABLE client_user_permission_overrides
  ADD CONSTRAINT client_user_permission_overrides_scope_check
  CHECK (scope IS NULL OR scope IN ('own', 'direct_reports', 'team', 'role_tree', 'all'));

UPDATE permissions
   SET allowed_scopes = '["own","direct_reports","team","role_tree","all"]'::jsonb
 WHERE allowed_scopes ? 'own';

CREATE OR REPLACE FUNCTION tenant_visible_user_ids(p_user_id UUID, p_scope TEXT)
RETURNS SETOF UUID
LANGUAGE sql
STABLE
AS $$
  WITH RECURSIVE reporting_tree(user_id) AS (
    SELECT u.user_id FROM users u WHERE u.user_id = p_user_id
    UNION
    SELECT child.user_id
      FROM users child
      JOIN reporting_tree parent ON child.reports_to_user_id = parent.user_id
  ),
  subordinate_roles(role_id) AS (
    SELECT child.role_id
      FROM users u JOIN roles child ON child.parent_role_id = u.role_id
     WHERE u.user_id = p_user_id
    UNION
    SELECT child.role_id
      FROM roles child
      JOIN subordinate_roles parent ON child.parent_role_id = parent.role_id
  )
  SELECT p_user_id WHERE p_scope = 'own'
  UNION
  SELECT user_id FROM reporting_tree WHERE p_scope = 'team'
  UNION
  SELECT u.user_id
    FROM users u
   WHERE p_scope = 'direct_reports'
     AND (u.user_id = p_user_id OR u.reports_to_user_id = p_user_id)
  UNION
  SELECT p_user_id WHERE p_scope = 'role_tree'
  UNION
  SELECT u.user_id
    FROM users u
    JOIN subordinate_roles sr ON sr.role_id = u.role_id
   WHERE p_scope = 'role_tree'
  UNION
  SELECT u.user_id FROM users u WHERE p_scope = 'all';
$$;
