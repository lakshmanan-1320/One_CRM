-- MASTER DATABASE MIGRATION: 031
-- Purpose: Soft-delete platform roles. A deleted role keeps its row (and its
-- unique role_code, so history and audit references stay valid) but is hidden
-- from the role catalog, cannot be assigned, and no longer occupies a level.

ALTER TABLE platform_roles
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_platform_roles_not_deleted
  ON platform_roles (hierarchy_level)
  WHERE deleted_at IS NULL;

-- Super Admin can never be soft-deleted either.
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
    OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
  ) THEN
    RAISE EXCEPTION 'Locked platform role "%" cannot be modified', OLD.role_code
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
