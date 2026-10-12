ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS task_category_id UUID REFERENCES task_categories(task_category_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_task_category_id
    ON tasks (task_category_id);
