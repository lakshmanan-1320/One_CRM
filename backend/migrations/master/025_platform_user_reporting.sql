ALTER TABLE platform_users
  ADD COLUMN IF NOT EXISTS reports_to_platform_user_id UUID
    REFERENCES platform_users(platform_user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_platform_users_reports_to
  ON platform_users(reports_to_platform_user_id);
