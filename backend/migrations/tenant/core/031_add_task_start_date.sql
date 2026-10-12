ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS start_date DATE;

CREATE INDEX IF NOT EXISTS idx_tasks_start_date
  ON tasks (start_date);
