async function createTask(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO tasks(
      assigned_to, created_by, entity_type, entity_id,
      title, description, priority, due_at
    )
    VALUES($1, $2, $3, $4, $5, $6, COALESCE($7, 'medium'), $8)
    RETURNING *, task_id AS id
  `;
  const assigned = data.assignedTo || auth.userId;
  const params = [
    assigned,
    auth.userId,
    data.entityType || null,
    data.entityId || null,
    data.title,
    data.description || null,
    data.priority || null,
    data.dueAt || null
  ];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

module.exports = {
  createTask
};

