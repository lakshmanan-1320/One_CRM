async function listEntities(auth, table, visibleClause, visibleParams = [], { client } = {}) {
  const allowedTables = ['leads', 'contacts', 'accounts', 'deals', 'tasks', 'calls'];
  if (!allowedTables.includes(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }

  const pool = client || auth.tenantPool;
  if (!pool) {
    return { rows: [] };
  }

  const sql = table === 'tasks'
    ? `SELECT t.*, t.task_id AS id,
         assignee.user_name AS assigned_to_name,
         creator.user_name AS created_by_name
       FROM tasks t
       LEFT JOIN users assignee ON assignee.user_id = t.assigned_to
       LEFT JOIN users creator ON creator.user_id = t.created_by
       WHERE (${visibleClause.replaceAll('assigned_to', 't.assigned_to')})
       ORDER BY t.created_at DESC LIMIT 200`
    : `SELECT * FROM ${table} WHERE (${visibleClause}) ORDER BY created_at DESC LIMIT 200`;
  return pool.query(sql, visibleParams);
}

module.exports = {
  listEntities
};

