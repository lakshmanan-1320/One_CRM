async function listEntities(auth, table, visibleClause, visibleParams = [], { client } = {}) {
  const allowedTables = ['leads', 'contacts', 'accounts', 'deals', 'tasks', 'calls'];
  if (!allowedTables.includes(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }

  const pool = client || auth.tenantPool;
  if (!pool) {
    return { rows: [] };
  }

  const sql = `SELECT * FROM ${table} WHERE (${visibleClause}) ORDER BY created_at DESC LIMIT 200`;
  return pool.query(sql, visibleParams);
}

module.exports = {
  listEntities
};

