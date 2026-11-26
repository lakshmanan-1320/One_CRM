-- Qualify user_id in the all-record branch so it cannot collide with the
-- user_id column exposed by the recursive reporting_tree CTE.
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
  SELECT reporting_tree.user_id FROM reporting_tree WHERE p_scope = 'team'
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
