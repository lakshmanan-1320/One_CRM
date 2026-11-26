-- The tenant role hierarchy is configured as ordered levels and can contain
-- multiple peer roles at each level. A user sees every user assigned to a
-- lower level, regardless of which peer role was first in the saved level.
CREATE OR REPLACE FUNCTION tenant_visible_user_ids(p_user_id UUID, p_scope TEXT)
RETURNS SETOF UUID
LANGUAGE sql
STABLE
AS $$
  WITH RECURSIVE preference(mode) AS (
    SELECT CASE WHEN setting_value->>'mode' = 'role' THEN 'role' ELSE 'reporting' END
      FROM tenant_settings
     WHERE setting_key = 'access_hierarchy_preference'
    UNION ALL
    SELECT 'reporting' WHERE NOT EXISTS (
      SELECT 1 FROM tenant_settings WHERE setting_key = 'access_hierarchy_preference'
    )
  ),
  reporting_tree(user_id) AS (
    SELECT u.user_id FROM users u WHERE u.user_id = p_user_id
    UNION
    SELECT child.user_id
      FROM users child
      JOIN reporting_tree parent ON child.reports_to_user_id = parent.user_id
  ),
  subordinate_roles(role_id) AS (
    SELECT subordinate.role_id
      FROM users actor
      JOIN roles actor_role ON actor_role.role_id = actor.role_id
      JOIN roles subordinate
        ON subordinate.hierarchy_level > actor_role.hierarchy_level
       AND NOT subordinate.is_client_admin
     WHERE actor.user_id = p_user_id
       AND actor_role.hierarchy_level > 0
  )
  SELECT p_user_id WHERE p_scope = 'own'
  UNION
  SELECT u.user_id
    FROM users u
    CROSS JOIN preference pref
   WHERE pref.mode = 'reporting'
     AND p_scope = 'direct_reports'
     AND (u.user_id = p_user_id OR u.reports_to_user_id = p_user_id)
  UNION
  SELECT reporting_tree.user_id
    FROM reporting_tree
    CROSS JOIN preference pref
   WHERE pref.mode = 'reporting'
     AND p_scope IN ('team', 'role_tree')
  UNION
  SELECT p_user_id WHERE p_scope IN ('direct_reports', 'team', 'role_tree')
    AND (SELECT mode FROM preference) = 'role'
  UNION
  SELECT u.user_id
    FROM users u
    JOIN subordinate_roles sr ON sr.role_id = u.role_id
   WHERE p_scope IN ('direct_reports', 'team', 'role_tree')
     AND (SELECT mode FROM preference) = 'role'
  UNION
  SELECT u.user_id FROM users u WHERE p_scope = 'all';
$$;
