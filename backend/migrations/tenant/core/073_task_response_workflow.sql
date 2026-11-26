-- Allow task assignees with the dedicated response permission to respond
-- without granting general task edit access.
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS response_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (response_status IN ('pending', 'accepted', 'declined')),
  ADD COLUMN IF NOT EXISTS response_reason TEXT,
  ADD COLUMN IF NOT EXISTS overdue_update TEXT,
  ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;

INSERT INTO permissions(permission_code, module_name, action_name, description, allowed_scopes, is_system)
VALUES ('tasks.respond', 'tasks', 'respond', 'Accept or decline assigned tasks, report delays, and complete assigned work.', '["own"]'::jsonb, true)
ON CONFLICT (permission_code) DO NOTHING;
