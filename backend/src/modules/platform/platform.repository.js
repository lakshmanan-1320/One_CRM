const bcrypt = require('bcryptjs');
const { tenantQuery } = require('../../../config/db');
const masterDb = require('../../infrastructure/masterDb');
const { createTenantPool } = require('../tenant/tenantProvisioning.service');

async function findClients(auth) {
  const sql = `
    SELECT
      t.tenant_id,
      t.tenant_name AS company_name,
      t.company_code,
      t.tenant_slug,
      COALESCE(NULLIF(t.industry_type, ''), t.settings->>'industry', 'general') AS industry,
      COALESCE(NULLIF(t.company_email, ''), t.settings->>'company_email', '') AS company_email,
      COALESCE(NULLIF(t.company_phone, ''), t.settings->>'company_phone', '') AS company_phone,
      COALESCE(NULLIF(t.website, ''), t.settings->>'website', '') AS website,
      COALESCE(NULLIF(t.address, ''), t.settings->'address'->>'address', t.settings->>'address', '') AS address,
      COALESCE(NULLIF(t.city, ''), t.settings->'address'->>'city', t.settings->>'city', '') AS city,
      COALESCE(NULLIF(t.state, ''), t.settings->'address'->>'state', t.settings->>'state', '') AS state,
      COALESCE(NULLIF(t.country, ''), t.settings->'address'->>'country', t.settings->>'country', 'India') AS country,
      COALESCE(NULLIF(t.postal_code, ''), t.settings->'address'->>'postal_code', t.settings->>'postal_code', '') AS postal_code,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'first_name', ''), '') AS admin_first_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'last_name', ''), '') AS admin_last_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'email', ''), '') AS admin_email,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'phone', ''), '') AS admin_phone,
      t.tenant_status,
      t.timezone,
      t.currency,
      t.settings,
      t.created_at,
      d.domain,
      db.database_name,
      db.database_status
    FROM tenants t
    LEFT JOIN tenant_domains d ON d.tenant_id = t.tenant_id AND d.is_primary = true
    LEFT JOIN tenant_databases db ON db.tenant_id = t.tenant_id
    ORDER BY t.created_at DESC
  `;
  return masterDb.query(sql);
}

async function findClientById(auth, id) {
  const sql = `
    SELECT
      t.tenant_id,
      t.tenant_name AS company_name,
      t.company_code,
      t.tenant_slug,
      COALESCE(NULLIF(t.industry_type, ''), t.settings->>'industry', 'general') AS industry,
      COALESCE(NULLIF(t.company_email, ''), t.settings->>'company_email', '') AS company_email,
      COALESCE(NULLIF(t.company_phone, ''), t.settings->>'company_phone', '') AS company_phone,
      COALESCE(NULLIF(t.website, ''), t.settings->>'website', '') AS website,
      COALESCE(NULLIF(t.address, ''), t.settings->'address'->>'address', t.settings->>'address', '') AS address,
      COALESCE(NULLIF(t.city, ''), t.settings->'address'->>'city', t.settings->>'city', '') AS city,
      COALESCE(NULLIF(t.state, ''), t.settings->'address'->>'state', t.settings->>'state', '') AS state,
      COALESCE(NULLIF(t.country, ''), t.settings->'address'->>'country', t.settings->>'country', 'India') AS country,
      COALESCE(NULLIF(t.postal_code, ''), t.settings->'address'->>'postal_code', t.settings->>'postal_code', '') AS postal_code,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'first_name', ''), '') AS admin_first_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'last_name', ''), '') AS admin_last_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'email', ''), '') AS admin_email,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'phone', ''), '') AS admin_phone,
      t.tenant_status,
      t.timezone,
      t.currency,
      t.settings,
      t.created_at,
      d.domain,
      db.database_name,
      db.database_status
    FROM tenants t
    LEFT JOIN tenant_domains d ON d.tenant_id = t.tenant_id AND d.is_primary = true
    LEFT JOIN tenant_databases db ON db.tenant_id = t.tenant_id
    WHERE t.tenant_id = $1
  `;
  return masterDb.query(sql, [id]);
}

async function updateClientStatus(auth, id, status) {
  const sql = `UPDATE tenants SET tenant_status = $2, updated_at = NOW() WHERE tenant_id = $1 RETURNING tenant_id, tenant_name AS company_name, tenant_status`;
  return masterDb.query(sql, [id, status]);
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

async function updateClient(auth, id, data) {
  const fields = [];
  const params = [id];

  const fieldMap = {
    company_name: 'tenant_name',
    company_code: 'company_code',
    industry: 'industry_type',
    company_email: 'company_email',
    company_phone: 'company_phone',
    website: 'website',
    address: 'address',
    city: 'city',
    state: 'state',
    country: 'country',
    postal_code: 'postal_code',
    timezone: 'timezone',
    currency: 'currency',
    tenant_status: 'tenant_status',
  };

  Object.entries(fieldMap).forEach(([prop, col]) => {
    if (data[prop] !== undefined) {
      params.push(data[prop]);
      fields.push(`${col} = $${params.length}`);
    }
  });

  if (fields.length > 0) {
    fields.push('updated_at = NOW()');
    const sql = `UPDATE tenants SET ${fields.join(', ')} WHERE tenant_id = $1 RETURNING *`;
    await masterDb.query(sql, params);
  }

  if (data.domain) {
    await masterDb.query(
      `UPDATE tenant_domains SET domain = $2, updated_at = NOW() WHERE tenant_id = $1 AND is_primary = true`,
      [id, data.domain]
    );
  }

  // Update admin_contact in settings if provided
  if (
    data.admin_first_name !== undefined ||
    data.admin_last_name !== undefined ||
    data.admin_email !== undefined ||
    data.admin_phone !== undefined
  ) {
    const curRes = await masterDb.query(`SELECT settings FROM tenants WHERE tenant_id = $1`, [id]);
    const currentSettings = curRes.rows[0]?.settings || {};
    const existingAdmin = currentSettings.admin_contact || {};
    const updatedAdmin = {
      first_name: data.admin_first_name !== undefined ? data.admin_first_name : (existingAdmin.first_name || ''),
      last_name: data.admin_last_name !== undefined ? data.admin_last_name : (existingAdmin.last_name || ''),
      email: data.admin_email !== undefined ? data.admin_email : (existingAdmin.email || ''),
      phone: data.admin_phone !== undefined ? data.admin_phone : (existingAdmin.phone || ''),
    };
    const newSettings = { ...currentSettings, admin_contact: updatedAdmin };
    await masterDb.query(`UPDATE tenants SET settings = $2, updated_at = NOW() WHERE tenant_id = $1`, [
      id,
      JSON.stringify(newSettings),
    ]);
  }

  // Update client admin user record in the tenant database
  if (
    data.admin_first_name ||
    data.admin_last_name ||
    data.admin_email ||
    data.admin_phone ||
    (data.admin_password && data.admin_password.trim().length >= 8)
  ) {
    try {
      const dbRes = await masterDb.query(
        `SELECT database_name FROM tenant_databases WHERE tenant_id = $1`,
        [id]
      );
      const dbName = dbRes.rows[0]?.database_name;
      if (dbName) {
        const pool = createTenantPool(dbName);
        try {
          const userUpdates = [];
          const userParams = [];

          if (data.admin_first_name || data.admin_last_name) {
            const fullName = `${data.admin_first_name || ''} ${data.admin_last_name || ''}`.trim();
            if (fullName) {
              userParams.push(fullName);
              userUpdates.push(`user_name = $${userParams.length}`);
            }
          }
          if (data.admin_email) {
            userParams.push(data.admin_email.trim().toLowerCase());
            userUpdates.push(`email = $${userParams.length}`);
          }
          if (data.admin_phone !== undefined) {
            userParams.push(data.admin_phone ? data.admin_phone.trim() : null);
            userUpdates.push(`mobile = $${userParams.length}`);
          }
          if (data.admin_password && data.admin_password.trim().length >= 8) {
            const hash = await bcrypt.hash(data.admin_password.trim(), 12);
            userParams.push(hash);
            userUpdates.push(`password_hash = $${userParams.length}`);
          }

          if (userUpdates.length > 0) {
            userUpdates.push('updated_at = NOW()');
            const updateSql = `
              UPDATE users
              SET ${userUpdates.join(', ')}
              WHERE user_id = (
                SELECT u.user_id FROM users u
                LEFT JOIN roles r ON r.role_id = u.role_id
                WHERE r.is_client_admin = true OR r.role_code = 'client_admin'
                ORDER BY u.created_at ASC
                LIMIT 1
              )
            `;
            await pool.query(updateSql, userParams);
          }
        } finally {
          await pool.end().catch(() => {});
        }
      }
    } catch (err) {
      console.error('[platform.repository] Failed to update tenant admin user:', err.message);
    }
  }

  return findClientById(auth, id);
}

async function deleteClient(auth, id) {
  const dbRes = await masterDb.query(
    `SELECT database_name FROM tenant_databases WHERE tenant_id = $1`,
    [id]
  );
  const databaseName = dbRes.rows[0]?.database_name || null;

  const delRes = await masterDb.query(`DELETE FROM tenants WHERE tenant_id = $1 RETURNING tenant_id`, [id]);

  return {
    deleted: delRes.rowCount > 0,
    tenant_id: id,
    database_name: databaseName,
  };
}

module.exports = {
  findClients,
  findClientById,
  updateClient,
  updateClientStatus,
  deleteClient,
  findPlans,
  createPlan,
  findModules,
  upsertTenantFeature,
  findPlatformUsers,
  findAuditLogs
};
