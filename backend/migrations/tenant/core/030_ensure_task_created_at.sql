-- Ensure older tenant databases can filter tasks by their creation date.
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_tasks_created_at
  ON tasks (created_at);
