const { tenantQuery } = require('../../../../config/db');

async function listEntities(auth, table, visibleClause, visibleParams = [], { client } = {}) {
  const allowedTables = ['leads', 'contacts', 'accounts', 'deals', 'tasks', 'calls'];
  if (!allowedTables.includes(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }

  const sql = `SELECT * FROM crm.${table} WHERE tenant_id = $1 AND (${visibleClause}) ORDER BY created_at DESC LIMIT 200`;
  const params = [auth.tenantId, ...visibleParams];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  listEntities
};
