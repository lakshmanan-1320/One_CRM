-- Extend tenant notes for the client Notes workspace.
ALTER TABLE notes ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE notes ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL;
UPDATE notes SET owner_user_id = created_by WHERE owner_user_id IS NULL AND created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notes_owner ON notes(owner_user_id);
