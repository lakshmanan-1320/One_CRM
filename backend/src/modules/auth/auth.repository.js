const { query, tenantQuery } = require('../../../config/db');

async function findPlatformUserByEmail(email, { client } = {}) {
  const sql = `SELECT id, name, email, password_hash, status FROM crm.platform_users WHERE lower(email) = lower($1)`;
  return client ? client.query(sql, [email]) : query(sql, [email]);
}

async function findTenantUserByEmail(email, { client } = {}) {
  const sql = `
    SELECT u.*,
           r.code AS role_code, r.name AS role_name, r.hierarchy_level, r.is_client_admin,
           t.name AS tenant_name, t.slug AS tenant_slug, t.status AS tenant_status
    FROM crm.users u
    JOIN crm.roles r ON r.id = u.role_id AND r.tenant_id = u.tenant_id
    JOIN crm.tenants t ON t.id = u.tenant_id
    WHERE lower(u.email) = lower($1)
    LIMIT 1
  `;
  return client ? client.query(sql, [email]) : query(sql, [email]);
}

async function updateLastLogin(tenantId, userId, { client } = {}) {
  const sql = `UPDATE crm.users SET last_login_at = now() WHERE id = $1 AND tenant_id = $2`;
  if (client) {
    return client.query(sql, [userId, tenantId]);
  }
  return tenantQuery({ tenantId, userId }, sql, [userId, tenantId]);
}

async function findActivePlanByCode(code, { client } = {}) {
  const sql = `SELECT id FROM crm.plans WHERE code = $1 AND is_active = true`;
  return client ? client.query(sql, [code]) : query(sql, [code]);
}

async function createTenant({ companyName, slug, industryType }, { client } = {}) {
  const sql = `INSERT INTO crm.tenants(name, slug, industry_type) VALUES($1, $2, $3) RETURNING id, name, slug`;
  return client.query(sql, [companyName, slug, industryType || null]);
}

async function createRole({ tenantId, name, code, hierarchyLevel, isSystem, isClientAdmin }, { client } = {}) {
  const sql = `
    INSERT INTO crm.roles(tenant_id, name, code, hierarchy_level, is_system, is_client_admin)
    VALUES($1, $2, $3, $4, $5, $6)
    RETURNING id
  `;
  return client.query(sql, [tenantId, name, code, hierarchyLevel, isSystem, isClientAdmin]);
}

async function createUser({ tenantId, roleId, name, email, passwordHash }, { client } = {}) {
  const sql = `
    INSERT INTO crm.users(tenant_id, role_id, name, email, password_hash, status, email_verified_at)
    VALUES($1, $2, $3, $4, $5, 'active', now())
    RETURNING id, name, email
  `;
  return client.query(sql, [tenantId, roleId, name, email, passwordHash]);
}

async function createSubscription({ tenantId, planId }, { client } = {}) {
  const sql = `INSERT INTO crm.subscriptions(tenant_id, plan_id, status, starts_at) VALUES($1, $2, 'active', now())`;
  return client.query(sql, [tenantId, planId]);
}

async function createTenantFeature({ tenantId, featureCode, enabled = true }, { client } = {}) {
  const sql = `
    INSERT INTO crm.tenant_features(tenant_id, feature_code, enabled)
    VALUES($1, $2, $3)
    ON CONFLICT(tenant_id, feature_code) DO NOTHING
  `;
  return client.query(sql, [tenantId, featureCode, enabled]);
}

async function getSystemPermissions({ client } = {}) {
  const sql = `SELECT id, code FROM crm.permissions WHERE is_system = true`;
  return client ? client.query(sql) : query(sql);
}

async function assignRolePermission({ roleId, permissionId, scope }, { client } = {}) {
  const sql = `
    INSERT INTO crm.role_permissions(role_id, permission_id, scope)
    VALUES($1, $2, $3)
    ON CONFLICT DO NOTHING
  `;
  return client.query(sql, [roleId, permissionId, scope]);
}

module.exports = {
  findPlatformUserByEmail,
  findTenantUserByEmail,
  updateLastLogin,
  findActivePlanByCode,
  createTenant,
  createRole,
  createUser,
  createSubscription,
  createTenantFeature,
  getSystemPermissions,
  assignRolePermission,
};
