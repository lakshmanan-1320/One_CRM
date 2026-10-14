-- Allow multiple roles to share a hierarchy level.
ALTER TABLE role_hierarchy DROP CONSTRAINT IF EXISTS role_hierarchy_hierarchy_level_key;
