async function createTask(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO tasks(
      assigned_to, created_by, entity_type, entity_id,
      title, description, priority, due_at, start_date, status
    )
    VALUES($1, $2, $3, $4, $5, $6, COALESCE($7, 'low'), $8, $9, 'open')
    RETURNING *, task_id AS id
  `;
  const assigned = data.assignedTo || auth.userId;
  const params = [
    assigned,
    data.createdBy || auth.userId,
    data.entityType || null,
    data.entityId || null,
    data.title,
    data.description || null,
    data.priority || null,
    data.dueAt || null,
    data.startDate || null
  ];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

async function updateTask(auth, id, data, visibleClause, visibleParams = [], { client } = {}) {
  const params = [
    id,
    data.title,
    data.description ?? null,
    data.assignedTo,
    data.createdBy,
    data.dueAt ?? null,
    data.priority,
    data.status,
    data.startDate ?? null,
    ...visibleParams,
  ];
  const pool = client || auth.tenantPool;
  return pool.query(
    `UPDATE tasks SET title = $2, description = $3, assigned_to = $4,
       created_by = $5, due_at = $6, priority = $7, status = $8,
       start_date = $9
     WHERE task_id = $1 AND (${visibleClause})
     RETURNING *, task_id AS id`,
    params
  );
}

async function deleteTask(auth, id, visibleClause, visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  return pool.query(
    `DELETE FROM tasks WHERE task_id = $1 AND (${visibleClause}) RETURNING task_id AS id`,
    [id, ...visibleParams]
  );
}

module.exports = {
  createTask,
  updateTask,
  deleteTask,
};

