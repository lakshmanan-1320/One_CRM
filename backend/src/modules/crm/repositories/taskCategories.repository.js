async function listTaskCategories(auth) {
  return auth.tenantPool.query(
    `SELECT task_category_id AS id, name, description, is_active, created_at, updated_at
     FROM task_categories ORDER BY name`
  );
}

async function createTaskCategory(auth, data) {
  return auth.tenantPool.query(
    `INSERT INTO task_categories (name, description, is_active)
     VALUES ($1, $2, $3)
     RETURNING task_category_id AS id, name, description, is_active, created_at, updated_at`,
    [data.name.trim(), data.description?.trim() || null, data.isActive ?? true]
  );
}

async function updateTaskCategory(auth, id, data) {
  return auth.tenantPool.query(
    `UPDATE task_categories
     SET name = $2, description = $3, is_active = $4, updated_at = NOW()
     WHERE task_category_id = $1
     RETURNING task_category_id AS id, name, description, is_active, created_at, updated_at`,
    [id, data.name.trim(), data.description?.trim() || null, data.isActive ?? true]
  );
}

async function deleteTaskCategory(auth, id) {
  return auth.tenantPool.query(
    'DELETE FROM task_categories WHERE task_category_id = $1 RETURNING task_category_id AS id',
    [id]
  );
}

module.exports = { listTaskCategories, createTaskCategory, updateTaskCategory, deleteTaskCategory };
