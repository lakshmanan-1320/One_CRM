-- Migration 068 carried legacy per-user navigation grants forward as explicit
-- overrides. That makes role access policies ineffective for those users.
-- Restore role inheritance for non-admin users; admins continue to bypass the
-- role policy, and individual overrides can be enabled again from Access Policies.
DELETE FROM client_user_navigation_overrides o
USING users u
JOIN roles r ON r.role_id = u.role_id
WHERE o.user_id = u.user_id
  AND COALESCE(r.is_client_admin, false) = false;
