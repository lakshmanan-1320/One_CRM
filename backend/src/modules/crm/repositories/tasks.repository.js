async function createTask(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO tasks(
      assigned_to, created_by, entity_type, entity_id,
      title, description, priority, due_at, start_date, status, task_category_id
    )
    VALUES($1, $2, $3, $4, $5, $6, COALESCE($7, 'low'), $8, $9, 'open', $10)
    RETURNING *, task_id AS id
  `;
  const assigned = data.assignedTo;
  const params = [
    assigned,
    auth.userId,
    data.entityType || null,
    data.entityId || null,
    data.title,
    data.description || null,
    data.priority || null,
    data.dueAt || null,
    data.startDate || null,
    data.taskCategoryId || null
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
    data.dueAt ?? null,
    data.priority,
    data.status,
    data.startDate ?? null,
    data.taskCategoryId ?? null,
    ...visibleParams,
  ];
  const pool = client || auth.tenantPool;
  return pool.query(
    `UPDATE tasks SET title = $2, description = $3, assigned_to = $4,
       due_at = $5, priority = $6, status = $7,
       start_date = $8, task_category_id = $9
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

async function setTaskActive(auth, id, isActive, visibleClause, visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  return pool.query(
    `UPDATE tasks SET is_active = $2
     WHERE task_id = $1 AND (${visibleClause})
     RETURNING *, task_id AS id`,
    [id, isActive, ...visibleParams]
  );
}

async function respondToTask(auth, id, { action, reason }) {
  const pool = auth.tenantPool;
  const current = await pool.query('SELECT * FROM tasks WHERE task_id=$1 AND assigned_to=$2', [id, auth.userId]);
  if (!current.rowCount) return { rows: [], rowCount: 0 };
  const task = current.rows[0];
  let sql;
  let params;
  if (action === 'accept' && task.response_status === 'pending' && task.status !== 'completed') {
    sql = `UPDATE tasks SET response_status='accepted', status='in_progress', responded_at=NOW() WHERE task_id=$1 AND assigned_to=$2 RETURNING *, task_id AS id`;
    params = [id, auth.userId];
  } else if (action === 'decline' && task.response_status === 'pending' && task.status !== 'completed') {
    sql = `UPDATE tasks SET response_status='declined', response_reason=$3, responded_at=NOW() WHERE task_id=$1 AND assigned_to=$2 RETURNING *, task_id AS id`;
    params = [id, auth.userId, reason];
  } else if (action === 'complete' && task.response_status === 'accepted' && task.status !== 'completed') {
    sql = `UPDATE tasks SET status='completed', completed_at=NOW() WHERE task_id=$1 AND assigned_to=$2 RETURNING *, task_id AS id`;
    params = [id, auth.userId];
  } else if (action === 'overdue_update' && task.due_at < new Date() && task.status !== 'completed') {
    sql = `UPDATE tasks SET overdue_update=$3 WHERE task_id=$1 AND assigned_to=$2 RETURNING *, task_id AS id`;
    params = [id, auth.userId, reason];
  } else {
    const error = new Error('This task cannot be updated with that action in its current state.');
    error.status = 409;
    error.code = 'TASK_RESPONSE_STATE_INVALID';
    throw error;
  }
  return pool.query(sql, params);
}

async function listTaskAssignees(auth, scope = 'own') {
  return auth.tenantPool.query(
    `SELECT u.user_id AS id, u.user_name AS name, u.email, u.role_id,
            r.role_name, r.role_code, r.is_client_admin
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
      WHERE u.user_status = 'active'
        AND COALESCE(r.is_client_admin, FALSE) = FALSE
      ORDER BY r.hierarchy_level, u.user_name`,
    []
  );
}

module.exports = {
  createTask,
  updateTask,
  deleteTask,
  setTaskActive,
  respondToTask,
  listTaskAssignees,
};

