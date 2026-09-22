const masterDb = require('../../infrastructure/masterDb');

async function getTenantEnabledFeatures(auth, tenantId, { client } = {}) {
  try {
    const sql = `
      SELECT feature_code, enabled, configuration
      FROM tenant_features
      WHERE tenant_id = $1 AND enabled = true
      ORDER BY feature_code
    `;
    const pool = client || auth.tenantPool || masterDb;
    return await pool.query(sql, [tenantId]);
  } catch (err) {
    return { rows: [] };
  }
}

async function getRolePermissions(auth, roleId, { client } = {}) {
  const pool = client || auth.tenantPool || masterDb;
  const sql = `
    SELECT p.permission_code AS code, p.module_name AS module, p.action_name AS action, rp.scope
    FROM role_permissions rp
    JOIN permissions p ON p.permission_id = rp.permission_id
    WHERE rp.role_id = $1
    ORDER BY p.module_name, p.action_name
  `;
  return pool.query(sql, [roleId]);
}

async function getAllSystemPermissions(auth, { client } = {}) {
  const pool = client || auth.tenantPool || masterDb;
  const sql = `
    SELECT permission_code AS code, module_name AS module, action_name AS action
    FROM permissions
    ORDER BY module_name, action_name
  `;
  return pool.query(sql);
}

module.exports = {
  getTenantEnabledFeatures,
  getRolePermissions,
  getAllSystemPermissions,
};
