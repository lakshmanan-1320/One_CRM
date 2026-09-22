async function findTeam(auth, { client } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return { rows: [] };

  if (auth.panel === 'client_admin') {
    const sql = `
      SELECT user_id, user_name AS name, email, role_id, reports_to_user_id
      FROM users
      WHERE user_status = 'active'
      ORDER BY user_name
    `;
    return pool.query(sql);
  }

  const sql = `
    WITH RECURSIVE team AS (
      SELECT user_id, user_name AS name, email, role_id, reports_to_user_id
      FROM users
      WHERE user_id = $1
      UNION ALL
      SELECT u.user_id, u.user_name AS name, u.email, u.role_id, u.reports_to_user_id
      FROM users u
      JOIN team t ON u.reports_to_user_id = t.user_id
    )
    SELECT * FROM team ORDER BY name
  `;
  return pool.query(sql, [auth.userId]);
}

module.exports = {
  findTeam
};

