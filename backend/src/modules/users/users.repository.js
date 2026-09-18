const { tenantQuery } = require('../../../config/db');

async function findUsers(auth, { client } = {}) {
  const sql = `
    WITH RECURSIVE team AS (
      SELECT id FROM crm.users WHERE id = $2 AND tenant_id = $1
      UNION ALL
      SELECT u.id FROM crm.users u JOIN team t ON u.reports_to_user_id = t.id WHERE u.tenant_id = $1
    )
    SELECT u.id, u.name, u.email, u.mobile, u.status, u.role_id,
           r.name AS role_name, r.code AS role_code, u.reports_to_user_id
    FROM crm.users u
    JOIN crm.roles r ON r.id = u.role_id
    WHERE u.tenant_id = $1 AND ($3 = 'client_admin' OR u.id IN (SELECT id FROM team))
    ORDER BY u.name
  `;
  const params = [auth.tenantId, auth.userId, auth.panel];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function findRoles(auth, { client } = {}) {
  const sql = `
    SELECT id, name, code, parent_role_id, hierarchy_level, is_system, is_client_admin, description
    FROM crm.roles
    WHERE tenant_id = $1
    ORDER BY hierarchy_level, name
  `;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function createRole(auth, { name, code, parentRoleId, hierarchyLevel, description }, { client } = {}) {
  const sql = `
    INSERT INTO crm.roles(tenant_id, name, code, parent_role_id, hierarchy_level, description)
    VALUES($1, $2, $3, $4, $5, $6)
    RETURNING *
  `;
  const params = [auth.tenantId, name, code, parentRoleId || null, hierarchyLevel, description || null];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function findRoleById(auth, roleId, { client } = {}) {
  const sql = `SELECT id, hierarchy_level, is_client_admin FROM crm.roles WHERE tenant_id = $1 AND id = $2`;
  return client ? client.query(sql, [auth.tenantId, roleId]) : tenantQuery(auth, sql, [auth.tenantId, roleId]);
}

async function createUser(auth, { roleId, reportsToUserId, name, email, mobile, passwordHash, status }, { client } = {}) {
  const sql = `
    INSERT INTO crm.users(tenant_id, role_id, reports_to_user_id, name, email, mobile, password_hash, status)
    VALUES($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING id, name, email, mobile, status, role_id, reports_to_user_id
  `;
  const params = [
    auth.tenantId,
    roleId,
    reportsToUserId,
    name,
    email,
    mobile || null,
    passwordHash,
    status
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function updateUserStatus(auth, userId, status, { client } = {}) {
  const sql = `UPDATE crm.users SET status = $3 WHERE id = $2 AND tenant_id = $1 RETURNING id, name, email, status`;
  const params = [auth.tenantId, userId, status];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  findUsers,
  findRoles,
  createRole,
  findRoleById,
  createUser,
  updateUserStatus
};
