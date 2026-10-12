ALTER TABLE calls
    ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL;

UPDATE calls
SET created_by_user_id = user_id
WHERE created_by_user_id IS NULL
  AND user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_calls_created_by_user
    ON calls (created_by_user_id);
