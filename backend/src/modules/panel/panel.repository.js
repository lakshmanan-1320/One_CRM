const { tenantQuery } = require('../../../config/db');

async function getTenantEnabledFeatures(auth, tenantId, { client } = {}) {
  const sql = `
    SELECT feature_code, enabled, configuration
    FROM crm.tenant_features
    WHERE tenant_id = $1 AND enabled = true
    ORDER BY feature_code
  `;
  return client ? client.query(sql, [tenantId]) : tenantQuery(auth, sql, [tenantId]);
}

async function getRolePermissions(auth, roleId, { client } = {}) {
  const sql = `
    SELECT p.code, p.module, p.action, rp.scope
    FROM crm.role_permissions rp
    JOIN crm.permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = $1
    ORDER BY p.module, p.action
  `;
  return client ? client.query(sql, [roleId]) : tenantQuery(auth, sql, [roleId]);
}

async function getAllSystemPermissions(auth, { client } = {}) {
  const sql = `SELECT code, module, action FROM crm.permissions ORDER BY module, action`;
  return client ? client.query(sql) : tenantQuery(auth, sql);
}

module.exports = {
  getTenantEnabledFeatures,
  getRolePermissions,
  getAllSystemPermissions
};
