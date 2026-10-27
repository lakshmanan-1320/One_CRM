const { tenantQuery } = require('../../../config/db');
const masterDb = require('../../infrastructure/masterDb');

// ── Company Profile (master `tenants` record, the same one the Super Admin edits) ──

/** Columns a Client Admin may update, keyed by API field name. */
const COMPANY_EDITABLE_COLUMNS = Object.freeze({
  company_email: 'company_email',
  company_phone: 'company_phone',
  website: 'website',
  address: 'address',
  city: 'city',
  state: 'state',
  postal_code: 'postal_code',
  country: 'country',
});

async function findCompanyProfile(tenantId) {
  return masterDb.query(
    `SELECT
       t.tenant_id,
       t.tenant_name AS company_name,
       t.company_code,
       COALESCE(NULLIF(t.industry_type, ''), t.settings->>'industry', 'general') AS industry,
       COALESCE(NULLIF(t.company_email, ''), t.settings->>'company_email', '') AS company_email,
       COALESCE(NULLIF(t.company_phone, ''), t.settings->>'company_phone', '') AS company_phone,
       COALESCE(NULLIF(t.website, ''), t.settings->>'website', '') AS website,
       COALESCE(NULLIF(t.address, ''), t.settings->'address'->>'address', t.settings->>'address', '') AS address,
       COALESCE(NULLIF(t.city, ''), t.settings->'address'->>'city', t.settings->>'city', '') AS city,
       COALESCE(NULLIF(t.state, ''), t.settings->'address'->>'state', t.settings->>'state', '') AS state,
       COALESCE(NULLIF(t.country, ''), t.settings->'address'->>'country', t.settings->>'country', 'India') AS country,
       COALESCE(NULLIF(t.postal_code, ''), t.settings->'address'->>'postal_code', t.settings->>'postal_code', '') AS postal_code,
       t.timezone,
       t.currency,
       t.tenant_status,
       t.logo_path,
       t.updated_at,
       d.domain
     FROM tenants t
     LEFT JOIN tenant_domains d ON d.tenant_id = t.tenant_id AND d.is_primary = true
     WHERE t.tenant_id = $1`,
    [tenantId]
  );
}

/** Updates ONLY the Client-Admin-editable columns; anything else in `data` is ignored. */
async function updateCompanyProfile(tenantId, data) {
  const sets = [];
  const params = [tenantId];
  for (const [field, column] of Object.entries(COMPANY_EDITABLE_COLUMNS)) {
    if (data[field] !== undefined) {
      params.push(data[field]);
      sets.push(`${column} = $${params.length}`);
    }
  }
  if (!sets.length) return { rowCount: 0, rows: [] };
  return masterDb.query(
    `UPDATE tenants SET ${sets.join(', ')}, updated_at = NOW() WHERE tenant_id = $1 RETURNING tenant_id`,
    params
  );
}

// ── My Profile (the signed-in client user's own record, tenant database) ──

async function findMyProfile(tenantPool, userId) {
  return tenantPool.query(
    `SELECT u.user_id, u.user_name, u.email, u.mobile, u.user_status, u.last_login_at,
            r.role_name, r.role_code, r.is_client_admin
     FROM users u
     JOIN roles r ON r.role_id = u.role_id
     WHERE u.user_id = $1`,
    [userId]
  );
}

/** Updates ONLY the user's own name / mobile. */
async function updateMyProfile(tenantPool, userId, data) {
  const sets = [];
  const params = [userId];
  if (data.user_name !== undefined) {
    params.push(data.user_name);
    sets.push(`user_name = $${params.length}`);
  }
  if (data.mobile !== undefined) {
    params.push(data.mobile || null);
    sets.push(`mobile = $${params.length}`);
  }
  if (!sets.length) return { rowCount: 0, rows: [] };
  return tenantPool.query(
    `UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE user_id = $1 RETURNING user_id`,
    params
  );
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
  COMPANY_EDITABLE_COLUMNS,
  findCompanyProfile,
  updateCompanyProfile,
  findMyProfile,
  updateMyProfile,
  findTenantFeatures,
};
