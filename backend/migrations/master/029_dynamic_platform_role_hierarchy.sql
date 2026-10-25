-- MASTER DATABASE MIGRATION: 029
-- Purpose: Database-driven platform role hierarchy (L1..Ln) and the
--          Organization Hierarchy navigation section.
--
-- * hierarchy_level 0  = unranked: the role exists but cannot be assigned
--                        to users until it is placed in the hierarchy.
-- * hierarchy_level 1  = reserved exclusively for Super Admin (locked).
-- * hierarchy_level 2+ = configurable; several roles may share a level.
--
-- Existing platform_users rows (role, reports_to_id) are NOT modified.
-- Reporting lines that violate seniority are preserved and flagged by the API.

ALTER TABLE platform_roles
  ADD COLUMN IF NOT EXISTS hierarchy_level INTEGER,
  ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_supervisory BOOLEAN NOT NULL DEFAULT false;

-- Super Admin must always exist as the locked L1 root role.
-- (Level is explicit: CHECK constraints are evaluated before ON CONFLICT,
--  so a re-run would otherwise reject the default level 0.)
INSERT INTO platform_roles (role_code, role_name, description, hierarchy_level)
VALUES ('super_admin', 'Super Admin', 'Full access to the entire CRM platform', 1)
ON CONFLICT (role_code) DO NOTHING;

-- Seed levels for the built-in roles; anything else starts unranked.
UPDATE platform_roles
SET hierarchy_level = CASE role_code
      WHEN 'super_admin' THEN 1
      WHEN 'admin' THEN 2
      WHEN 'manager' THEN 3
      WHEN 'employee' THEN 4
      ELSE 0
    END
WHERE hierarchy_level IS NULL;

UPDATE platform_roles
SET is_system = true
WHERE role_code IN ('super_admin', 'admin', 'manager', 'employee');

UPDATE platform_roles
SET is_locked = true, is_active = true, hierarchy_level = 1
WHERE role_code = 'super_admin';

-- Preserve the existing manager-only ticket authority (reclassify / assign / close).
UPDATE platform_roles
SET is_supervisory = true
WHERE role_code = 'manager';

ALTER TABLE platform_roles
  ALTER COLUMN hierarchy_level SET DEFAULT 0,
  ALTER COLUMN hierarchy_level SET NOT NULL;

ALTER TABLE platform_roles
  DROP CONSTRAINT IF EXISTS platform_roles_hierarchy_level_check;
ALTER TABLE platform_roles
  ADD CONSTRAINT platform_roles_hierarchy_level_check
  CHECK (hierarchy_level >= 0);

-- L1 is exclusively Super Admin, and Super Admin is always L1.
ALTER TABLE platform_roles
  DROP CONSTRAINT IF EXISTS platform_roles_level_one_super_admin_check;
ALTER TABLE platform_roles
  ADD CONSTRAINT platform_roles_level_one_super_admin_check
  CHECK ((role_code = 'super_admin') = (hierarchy_level = 1));

CREATE INDEX IF NOT EXISTS idx_platform_roles_hierarchy_level
  ON platform_roles (hierarchy_level);

-- Defence in depth: locked roles cannot be re-coded, re-levelled,
-- deactivated, unlocked or deleted, regardless of the caller.
CREATE OR REPLACE FUNCTION protect_locked_platform_roles()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_locked THEN
      RAISE EXCEPTION 'Locked platform role "%" cannot be deleted', OLD.role_code
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_locked AND (
       NEW.role_code IS DISTINCT FROM OLD.role_code
    OR NEW.hierarchy_level IS DISTINCT FROM OLD.hierarchy_level
    OR NEW.is_active IS DISTINCT FROM OLD.is_active
    OR NEW.is_locked IS DISTINCT FROM OLD.is_locked
  ) THEN
    RAISE EXCEPTION 'Locked platform role "%" cannot be modified', OLD.role_code
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_platform_roles_protect_locked ON platform_roles;
CREATE TRIGGER trg_platform_roles_protect_locked
  BEFORE UPDATE OR DELETE ON platform_roles
  FOR EACH ROW EXECUTE FUNCTION protect_locked_platform_roles();

-- ── Organization Hierarchy navigation: one section, three permissioned pages ──
-- (024_sync_current_platform_navigation pruned the earlier hierarchy menu.)
INSERT INTO platform_navigation_menus (menu_key, menu_label, menu_path, icon, sort_order, is_active)
VALUES ('hierarchy', 'Organization Hierarchy', '/platform/hierarchy/tree', 'hierarchy', 26, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO platform_navigation_submenus (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
VALUES
  ('hierarchy', 'hierarchy_tree', 'Hierarchy Tree', '/platform/hierarchy/tree', 10, true),
  ('hierarchy', 'hierarchy_matrix', 'Hierarchy Matrix', '/platform/hierarchy/matrix', 20, true),
  ('hierarchy', 'role_hierarchy', 'Role Hierarchy', '/platform/hierarchy/roles', 30, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
