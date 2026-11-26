BEGIN;

ALTER TABLE healthcare_doctors
  ADD COLUMN IF NOT EXISTS user_id UUID
  REFERENCES users(user_id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_healthcare_doctors_user_id
  ON healthcare_doctors(user_id)
  WHERE user_id IS NOT NULL;

COMMIT;
