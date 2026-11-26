-- Make the workspace choose one source of hierarchy-based record visibility.
INSERT INTO tenant_settings(setting_key, setting_value)
VALUES ('access_hierarchy_preference', '{"mode":"reporting"}'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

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
