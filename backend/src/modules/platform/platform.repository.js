const { tenantQuery } = require('../../../config/db');

async function findClients(auth, { client } = {}) {
  const sql = `
    SELECT t.*, p.name AS plan_name, s.status AS subscription_status
    FROM crm.tenants t
    LEFT JOIN LATERAL (
      SELECT * FROM crm.subscriptions WHERE tenant_id = t.id ORDER BY created_at DESC LIMIT 1
    ) s ON true
    LEFT JOIN crm.plans p ON p.id = s.plan_id
    ORDER BY t.created_at DESC
  `;
  return client ? client.query(sql) : tenantQuery(auth, sql, []);
}

async function findClientById(auth, id, { client } = {}) {
  const sql = `
    SELECT t.*,
      COALESCE((SELECT count(*) FROM crm.users u WHERE u.tenant_id = t.id), 0)::int AS users_count,
      COALESCE((SELECT jsonb_agg(tf ORDER BY tf.feature_code) FROM crm.tenant_features tf WHERE tf.tenant_id = t.id), '[]') AS features
    FROM crm.tenants t
    WHERE t.id = $1
  `;
  return client ? client.query(sql, [id]) : tenantQuery(auth, sql, [id]);
}

async function updateClientStatus(auth, id, status, { client } = {}) {
  const sql = `UPDATE crm.tenants SET status = $2 WHERE id = $1 RETURNING id, name, status`;
  return client ? client.query(sql, [id, status]) : tenantQuery(auth, sql, [id, status]);
}

async function findPlans(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.plans ORDER BY price`;
  return client ? client.query(sql) : tenantQuery(auth, sql, []);
}

async function createPlan(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.plans(
      name, code, price, billing_cycle, user_limit, storage_limit_mb, module_access, limits
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *
  `;
  const params = [
    data.name,
    data.code,
    data.price,
    data.billingCycle,
    data.userLimit || null,
    data.storageLimitMb || null,
    JSON.stringify(data.moduleAccess || {}),
    JSON.stringify(data.limits || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function findModules(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.module_definitions ORDER BY module_type, name`;
  return client ? client.query(sql) : tenantQuery(auth, sql, []);
}

async function upsertTenantFeature(auth, tenantId, feature, { client } = {}) {
  const sql = `
    INSERT INTO crm.tenant_features(tenant_id, feature_code, enabled, configuration)
    VALUES($1, $2, $3, $4)
    ON CONFLICT(tenant_id, feature_code)
    DO UPDATE SET enabled = EXCLUDED.enabled, configuration = EXCLUDED.configuration
  `;
  const params = [
    tenantId,
    feature.featureCode,
    feature.enabled,
    JSON.stringify(feature.configuration || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function findPlatformUsers(auth, { client } = {}) {
  const sql = `
    SELECT u.id, u.tenant_id, u.name, u.email, u.status, r.name AS role_name, t.name AS tenant_name
    FROM crm.users u
    JOIN crm.roles r ON r.id = u.role_id
    JOIN crm.tenants t ON t.id = u.tenant_id
    ORDER BY u.created_at DESC
    LIMIT 500
  `;
  return client ? client.query(sql) : tenantQuery(auth, sql, []);
}

async function findAuditLogs(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.audit_logs ORDER BY created_at DESC LIMIT 500`;
  return client ? client.query(sql) : tenantQuery(auth, sql, []);
}

module.exports = {
  findClients,
  findClientById,
  updateClientStatus,
  findPlans,
  createPlan,
  findModules,
  upsertTenantFeature,
  findPlatformUsers,
  findAuditLogs
};
