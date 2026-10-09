-- Keep the reporting column used by platform user queries available on
-- databases created before reports_to_id was included in the base schema.
ALTER TABLE platform_users
  ADD COLUMN IF NOT EXISTS reports_to_id UUID
    REFERENCES platform_users(platform_user_id) ON DELETE SET NULL;

-- Migration 025 introduced reports_to_platform_user_id on some installations.
-- Preserve any reporting assignments stored in that compatibility column.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'platform_users'
      AND column_name = 'reports_to_platform_user_id'
  ) THEN
    EXECUTE 'UPDATE platform_users
             SET reports_to_id = reports_to_platform_user_id
             WHERE reports_to_id IS NULL
               AND reports_to_platform_user_id IS NOT NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_platform_users_reports_to_id
  ON platform_users(reports_to_id);
