CREATE TABLE IF NOT EXISTS task_categories (
    task_category_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_categories_name_unique
    ON task_categories (LOWER(name));

CREATE INDEX IF NOT EXISTS idx_task_categories_active
    ON task_categories (is_active);
