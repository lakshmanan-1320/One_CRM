const { tenantQuery } = require('../../../config/db');

async function findTenantById(auth, tenantId, { client } = {}) {
  const sql = `SELECT * FROM crm.tenants WHERE id = $1`;
  return client ? client.query(sql, [tenantId]) : tenantQuery(auth, sql, [tenantId]);
}

async function updateTenant(auth, tenantId, data, { client } = {}) {
  const sql = `
    UPDATE crm.tenants
    SET name = COALESCE($2, name),
        industry_type = COALESCE($3, industry_type),
        timezone = COALESCE($4, timezone),
        currency = COALESCE($5, currency),
        date_format = COALESCE($6, date_format),
        address = COALESCE($7, address),
        settings = COALESCE($8, settings)
    WHERE id = $1
    RETURNING *
  `;
  const params = [
    tenantId,
    data.name,
    data.industryType,
    data.timezone,
    data.currency,
    data.dateFormat,
    data.address ? JSON.stringify(data.address) : null,
    data.settings ? JSON.stringify(data.settings) : null
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function findTenantFeatures(auth, tenantId, { client } = {}) {
  const sql = `
    SELECT tf.*, md.code AS module_code, md.name AS module_name
    FROM crm.tenant_features tf
    LEFT JOIN crm.module_definitions md ON md.id = tf.module_id
    WHERE tf.tenant_id = $1
    ORDER BY tf.feature_code
  `;
  return client ? client.query(sql, [tenantId]) : tenantQuery(auth, sql, [tenantId]);
}

module.exports = {
  findTenantById,
  updateTenant,
  findTenantFeatures
};
