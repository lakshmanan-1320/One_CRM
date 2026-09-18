const { tenantQuery } = require('../../../../config/db');

async function findTeam(auth, { client } = {}) {
  const sql = `
    WITH RECURSIVE team AS (
      SELECT id, name, email, role_id, reports_to_user_id
      FROM crm.users
      WHERE id = $2 AND tenant_id = $1
      UNION ALL
      SELECT u.id, u.name, u.email, u.role_id, u.reports_to_user_id
      FROM crm.users u
      JOIN team t ON u.reports_to_user_id = t.id
      WHERE u.tenant_id = $1
    )
    SELECT * FROM team ORDER BY name
  `;
  const params = [auth.tenantId, auth.userId];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  findTeam
};
