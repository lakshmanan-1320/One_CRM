/**
 * src/modules/tenant/tenantProvisioning.service.js
 *
 * Automates end-to-end client tenant onboarding.
 *
 * Provisioning is a STEP-BY-STEP state machine — NOT a single transaction.
 * PostgreSQL CREATE DATABASE cannot participate in a normal transaction.
 *
 * Steps:
 *   1. Pre-flight duplicate check (company_code, domain)
 *   2. INSERT tenant → status = PROVISIONING          (Master DB)
 *   3. Generate safe database name: tenant_<first12ofUUID>
 *   4. INSERT tenant_databases metadata               (Master DB)
 *   5. CREATE DATABASE <database_name>               (PostgreSQL DDL — no transaction)
 *   6. Run Core tenant schema migrations ONLY         (Tenant DB — 52 Core tables)
 *   7. Seed: roles → permissions → Client Admin user  (Tenant DB)
 *   8. INSERT tenant_domains                          (Master DB)
 *   9. UPDATE tenant → status = ACTIVE               (Master DB)
 *  10. UPDATE tenant_databases → status = ACTIVE     (Master DB)
 *
 * Failure handling:
 *   - Any step after #2 → tenant_status = FAILED
 *   - DB created (step 5+) on failure → database_status = MIGRATION_FAILED
 *   - Optional cleanup: DROP DATABASE on failure if PROVISIONING_CLEANUP_ON_FAILURE=true
 *   - Catches PostgreSQL error 23505 for unique-constraint race-conditions
 */

const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const masterDb = require('../../infrastructure/masterDb');
const {
  runCoreTenantMigrations,
  runTenantMigrations,
} = require('../../infrastructure/tenant/tenantMigrationRunner');
const { signAccess, signRefresh } = require('../../common/utils/jwt');
const ApiError = require('../../common/errors/ApiError');
const { assertDisposableMasterUrl, assertDisposableTenantName } = require('../../infrastructure/tenant/disposableDatabaseGuard');

const PROVISIONING_DATABASE_URL = process.env.PROVISIONING_DATABASE_URL;
const TENANT_DB_HOST = process.env.TENANT_DB_HOST || 'localhost';
const TENANT_DB_PORT = Number(process.env.TENANT_DB_PORT) || 5432;
const TENANT_DB_DEFAULT_USER = process.env.TENANT_DB_DEFAULT_USER;
const TENANT_DB_SECRET_REF = process.env.TENANT_DB_SECRET_REF || 'TENANT_DB_DEFAULT_PASS';
const CLEANUP_ON_FAILURE = process.env.PROVISIONING_CLEANUP_ON_FAILURE !== 'false'; // default: true

/**
 * Generates a safe, deterministic database name from a UUID.
 * tenant_8f7c3e21a4bc  (first 12 hex chars, always lowercase, alpha-safe)
 */
function generateDbName(tenantId, isTest = false) {
  const safe = tenantId.replace(/-/g, '').slice(0, 12);
  return isTest ? `tenant_test_${safe.slice(0, 7)}` : `tenant_${safe}`;
}

/**
 * Create a pg.Pool connected to a specific tenant database.
 * Used after provisioning to seed data.
 */
function createTenantPool(databaseName) {
  const password = process.env[TENANT_DB_SECRET_REF] || process.env.TENANT_DB_DEFAULT_PASS;
  if (!password || !TENANT_DB_DEFAULT_USER) {
    throw new Error('TENANT_DB_DEFAULT_USER and TENANT_DB_DEFAULT_PASS must be set to seed tenant DB');
  }
  return new Pool({
    connectionString: `postgresql://${TENANT_DB_DEFAULT_USER}:${encodeURIComponent(password)}@${TENANT_DB_HOST}:${TENANT_DB_PORT}/${databaseName}`,
    max: 3,
    connectionTimeoutMillis: 5000,
  });
}

/**
 * Creates the PostgreSQL database. Requires a provisioning connection
 * with CREATEDB privilege (PROVISIONING_DATABASE_URL).
 */
async function createDatabase(databaseName) {
  if (!PROVISIONING_DATABASE_URL) {
    throw new Error('PROVISIONING_DATABASE_URL is not set — required for database creation');
  }
  const provisionPool = new Pool({ connectionString: PROVISIONING_DATABASE_URL, max: 1 });
  try {
    if (!/^tenant_[a-z0-9_]+$/.test(databaseName)) {
      throw new Error(`Invalid database name format: ${databaseName}`);
    }
    await provisionPool.query(`CREATE DATABASE "${databaseName}"`);
  } finally {
    await provisionPool.end().catch(() => {});
  }
}

/**
 * Drops a tenant database on failed provisioning.
 */
async function dropDatabase(databaseName) {
  if (!PROVISIONING_DATABASE_URL) return;
  const provisionPool = new Pool({ connectionString: PROVISIONING_DATABASE_URL, max: 1 });
  try {
    await provisionPool.query(
      `SELECT pg_terminate_backend(pg_stat_activity.pid)
       FROM pg_stat_activity
       WHERE pg_stat_activity.datname = $1 AND pid <> pg_backend_pid()`,
      [databaseName]
    );
    await provisionPool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
    console.log(`[provisioning] Cleaned up database: ${databaseName}`);
  } catch (err) {
    console.warn(`[provisioning] Could not drop database ${databaseName}:`, err.message);
  } finally {
    await provisionPool.end().catch(() => {});
  }
}

/**
 * Seed system roles, permissions, and the initial Client Admin user into a new tenant DB.
 */
async function seedTenantData(tenantPool, { adminName, email, passwordHash, phone }) {
  const client = await tenantPool.connect();
  try {
    await client.query('BEGIN');

    // ── Seed system permissions ─────────────────────────────────────────────
    const systemPermissions = [
      { code: 'leads.view',    module: 'leads',    action: 'view'   },
      { code: 'leads.create',  module: 'leads',    action: 'create' },
      { code: 'leads.update',  module: 'leads',    action: 'update' },
      { code: 'leads.delete',  module: 'leads',    action: 'delete' },
      { code: 'deals.view',    module: 'deals',    action: 'view'   },
      { code: 'deals.create',  module: 'deals',    action: 'create' },
      { code: 'deals.update',  module: 'deals',    action: 'update' },
      { code: 'deals.delete',  module: 'deals',    action: 'delete' },
      { code: 'contacts.view', module: 'contacts', action: 'view'   },
      { code: 'contacts.create', module: 'contacts', action: 'create' },
      { code: 'contacts.update', module: 'contacts', action: 'update' },
      { code: 'contacts.delete', module: 'contacts', action: 'delete' },
      { code: 'accounts.view', module: 'accounts', action: 'view'   },
      { code: 'accounts.create', module: 'accounts', action: 'create' },
      { code: 'accounts.update', module: 'accounts', action: 'update' },
      { code: 'users.view',    module: 'users',    action: 'view'   },
      { code: 'users.create',  module: 'users',    action: 'create' },
      { code: 'users.update',  module: 'users',    action: 'update' },
      { code: 'reports.view',  module: 'reports',  action: 'view'   },
    ];

    const permMap = {};
    for (const p of systemPermissions) {
      const { rows } = await client.query(
        `INSERT INTO permissions (permission_code, module_name, action_name, is_system)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (permission_code) DO UPDATE SET module_name = EXCLUDED.module_name
         RETURNING permission_id`,
        [p.code, p.module, p.action]
      );
      permMap[p.code] = rows[0].permission_id;
    }

    const permIds = Object.values(permMap);

    // ── Seed roles ───────────────────────────────────────────────────────────
    const { rows: adminRoleRows } = await client.query(
      `INSERT INTO roles (role_name, role_code, hierarchy_level, is_system, is_client_admin)
       VALUES ('Admin', 'client_admin', 1, true, true)
       ON CONFLICT (role_code) DO UPDATE SET is_client_admin = true, hierarchy_level = EXCLUDED.hierarchy_level
       RETURNING role_id`
    );
    const clientAdminRoleId = adminRoleRows[0].role_id;

    const { rows: managerRows } = await client.query(
      `INSERT INTO roles (role_name, role_code, parent_role_id, hierarchy_level, is_system, is_client_admin)
       VALUES ('Manager', 'manager', $1, 2, true, false)
       ON CONFLICT (role_code) DO UPDATE SET parent_role_id = EXCLUDED.parent_role_id,
         hierarchy_level = EXCLUDED.hierarchy_level, is_system = true, is_client_admin = false
       RETURNING role_id`,
      [clientAdminRoleId]
    );
    const managerRoleId = managerRows[0].role_id;

    const { rows: employeeRows } = await client.query(
      `INSERT INTO roles (role_name, role_code, parent_role_id, hierarchy_level, is_system, is_client_admin)
       VALUES ('Employee', 'employee', $1, 3, true, false)
       ON CONFLICT (role_code) DO UPDATE SET parent_role_id = EXCLUDED.parent_role_id,
         hierarchy_level = EXCLUDED.hierarchy_level, is_system = true, is_client_admin = false
       RETURNING role_id`,
      [managerRoleId]
    );
    const employeeRoleId = employeeRows[0].role_id;

    // Core migrations run before tenant data is seeded, so the hierarchy
    // snapshot migration has no roles to copy for a newly provisioned tenant.
    // Seed the initial saved hierarchy once these role IDs exist.
    await client.query(
      `INSERT INTO role_hierarchy (role_id, parent_role_id, hierarchy_level)
       VALUES ($1, NULL, 1), ($2, $1, 2), ($3, $2, 3)
       ON CONFLICT (role_id) DO UPDATE
       SET parent_role_id = EXCLUDED.parent_role_id,
           hierarchy_level = EXCLUDED.hierarchy_level,
           updated_at = NOW()`,
      [clientAdminRoleId, managerRoleId, employeeRoleId]
    );

    // ── Assign permissions to roles ──────────────────────────────────────────
    for (const permId of permIds) {
      // Client Admin: all scope
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id, scope) VALUES ($1, $2, 'all') ON CONFLICT DO NOTHING`,
        [clientAdminRoleId, permId]
      );
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id, scope) VALUES ($1, $2, 'team') ON CONFLICT DO NOTHING`,
        [managerRoleId, permId]
      );
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id, scope) VALUES ($1, $2, 'own') ON CONFLICT DO NOTHING`,
        [employeeRoleId, permId]
      );
    }

    // Grant administrative lead management permissions to client_admin
    await client.query(
      `INSERT INTO role_permissions (role_id, permission_id, scope)
       SELECT $1, permission_id, 'all'
       FROM permissions
       WHERE permission_code IN ('leads.manage_forms', 'leads.manage_sources', 'leads.manage_rules', 'leads.manage_integrations', 'leads.view_integration_events')
       ON CONFLICT (role_id, permission_id) DO NOTHING`,
      [clientAdminRoleId]
    );

    // ── Seed initial Client Admin user with hashed password ───────────────────
    const { rows: userRows } = await client.query(
      `INSERT INTO users (role_id, user_name, email, mobile, password_hash, user_status, email_verified_at, token_version)
       VALUES ($1, $2, $3, $4, $5, 'active', NOW(), 1)
       RETURNING user_id, user_name, email`,
      [clientAdminRoleId, adminName, email, phone || null, passwordHash]
    );
    const adminUser = userRows[0];

    await client.query('COMMIT');

    return { adminUser, clientAdminRoleId };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Super Admin Client Creation API implementation:
 * POST /api/platform/clients
 *
 * Provisions Core CRM database only, seeds Client Admin with bcrypt hashed password,
 * applies pre-flight and unique constraint conflict checks, and returns safe response format.
 *
 * @param {object} data Validated request body conforming to createClientSchema
 */
async function createClientTenant(data) {
  if (data.isTest) assertDisposableMasterUrl(process.env.MASTER_DATABASE_URL);
  const companyName = data.company_name.trim();
  const companyCode = data.company_code.trim();
  const tenantSlug = companyCode.toLowerCase();
  const industry = data.industry.trim().toLowerCase();
  const domain = data.domain.trim().toLowerCase();
  const timezone = data.timezone.trim();
  const currency = data.currency.trim().toUpperCase();
  const adminFirstName = data.admin_first_name ? data.admin_first_name.trim() : '';
  const adminLastName = data.admin_last_name ? data.admin_last_name.trim() : '';
  const adminName = [adminFirstName, adminLastName].filter(Boolean).join(' ').trim() || 'Client Admin';
  const adminEmail = data.admin_email.trim().toLowerCase();
  const adminPhone = data.admin_phone ? data.admin_phone.trim() : null;
  const adminPassword = data.admin_password;

  // ── Pre-flight duplicate check (race conditions also handled in catch) ──────
  const { rows: existingTenant } = await masterDb.query(
    `SELECT tenant_id FROM tenants WHERE company_code = $1 OR tenant_slug = $2`,
    [companyCode, tenantSlug]
  );
  if (existingTenant.length > 0) {
    throw ApiError.badRequest('Company code already exists', 'DUPLICATE_COMPANY_CODE');
  }

  const { rows: existingDomain } = await masterDb.query(
    `SELECT tenant_domain_id FROM tenant_domains WHERE LOWER(domain) = LOWER($1)`,
    [domain]
  );
  if (existingDomain.length > 0) {
    throw ApiError.badRequest('Domain already exists', 'DUPLICATE_DOMAIN');
  }

  const companyEmail = data.company_email.trim().toLowerCase();
  const companyPhone = data.company_phone.trim();
  const website = data.website?.trim() || null;
  const address = data.address?.trim() || null;
  const city = data.city?.trim() || null;
  const state = data.state?.trim() || null;
  const country = data.country.trim();
  const postalCode = data.postal_code?.trim() || null;

  let tenantId = null;
  let databaseName = null;
  let dbCreated = false;
  let tenantDatabaseId = null;
  let succeeded = false;

  try {
    // ── Step 1: Insert tenant (PROVISIONING) ─────────────────────────────────
    const { rows: tenantRows } = await masterDb.query(
      `INSERT INTO tenants
         (tenant_name, tenant_slug, company_code, industry_type,
          company_email, company_phone, website, address, city, state, country, postal_code,
          tenant_status, timezone, currency, settings)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'PROVISIONING', $13, $14, $15)
       RETURNING tenant_id, tenant_name, tenant_slug, company_code`,
      [
        companyName,
        tenantSlug,
        companyCode,
        industry,
        companyEmail,
        companyPhone,
        website,
        address,
        city,
        state,
        country,
        postalCode,
        timezone,
        currency,
        JSON.stringify({
          admin_contact: {
            first_name: adminFirstName,
            last_name: adminLastName,
            email: adminEmail,
            phone: adminPhone,
          }
        }),
      ]
    );

    tenantId = tenantRows[0].tenant_id;

    // ── Step 2: Generate safe database name ────────────────────────────────
    databaseName = data.databaseName || generateDbName(tenantId, Boolean(data.isTest));
    if (data.isTest) assertDisposableTenantName(databaseName);

    // ── Step 3: Insert tenant_databases metadata ───────────────────────────
    const { rows: dbRows } = await masterDb.query(
      `INSERT INTO tenant_databases
         (tenant_id, database_name, database_host, database_port,
          database_secret_reference, database_status)
       VALUES ($1, $2, $3, $4, $5, 'PROVISIONING')
       RETURNING tenant_database_id`,
      [tenantId, databaseName, TENANT_DB_HOST, TENANT_DB_PORT, TENANT_DB_SECRET_REF]
    );
    tenantDatabaseId = dbRows[0].tenant_database_id;

    // ── Step 4: CREATE DATABASE (DDL outside transaction) ──────────────────
    await createDatabase(databaseName);
    dbCreated = true;

    // ── Step 5: Run Core CRM migrations ONLY (52 Core tables) ───────────────
    console.log(`[provisioning] Running Core CRM migrations for ${databaseName}`);
    const migrationResult = await runCoreTenantMigrations(databaseName);
    if (!migrationResult.success) {
      throw new Error(`Core tenant migration failed: ${migrationResult.error?.message}`);
    }

    // ── Step 6: Hash admin_password & seed Client Admin ────────────────────
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    const tenantPool = createTenantPool(databaseName);

    let adminUser;
    try {
      const seeded = await seedTenantData(tenantPool, {
        adminName,
        email: adminEmail,
        passwordHash,
        phone: adminPhone,
      });
      adminUser = seeded.adminUser;

      // Copy platform template fields from platform_settings if configured
      try {
        const { rows: tplRows } = await masterDb.query(
          "SELECT setting_value FROM platform_settings WHERE setting_key = 'lead_form_default_template'"
        );
        if (tplRows.length > 0 && Array.isArray(tplRows[0].setting_value?.fields)) {
          const templateFields = tplRows[0].setting_value.fields;
          for (const f of templateFields) {
            if (!f.field_key) continue;
            await tenantPool.query(
              `INSERT INTO field_definitions (
                module_code, entity_type, field_key, label, field_type,
                required, is_system, is_fixed, is_platform_locked, display_order, placeholder, help_text, options, active
              ) VALUES (
                'leads', 'leads', $1, $2, $3,
                $4, $5, $6, $7, $8, $9, $10, $11, $12
              )
              ON CONFLICT (entity_type, field_key) DO UPDATE SET
                label = EXCLUDED.label,
                field_type = EXCLUDED.field_type,
                required = EXCLUDED.required,
                placeholder = EXCLUDED.placeholder,
                help_text = EXCLUDED.help_text,
                options = EXCLUDED.options,
                active = EXCLUDED.active`,
              [
                f.field_key,
                f.label || f.field_key,
                f.field_type || 'text',
                Boolean(f.required),
                Boolean(f.is_system),
                Boolean(f.is_fixed),
                Boolean(f.is_platform_locked),
                Number(f.display_order || 99),
                f.placeholder || null,
                f.help_text || null,
                JSON.stringify(f.options || []),
                f.active !== false
              ]
            );
          }
        }
      } catch (tplErr) {
        console.warn('[provisioning] Warning: Copying platform lead form template failed:', tplErr.message);
      }
    } finally {
      await tenantPool.end().catch(() => {});
    }

    // ── Step 7: Insert tenant_domains ─────────────────────────────────────
    await masterDb.query(
      `INSERT INTO tenant_domains (tenant_id, domain, domain_type, is_primary, domain_status)
       VALUES ($1, $2, 'subdomain', true, 'active')`,
      [tenantId, domain]
    );

    // ── Step 8 & 9: Mark tenant and database as ACTIVE ────────────────────
    await masterDb.query(
      `UPDATE tenants SET tenant_status = 'ACTIVE', updated_at = NOW() WHERE tenant_id = $1`,
      [tenantId]
    );
    await masterDb.query(
      `UPDATE tenant_databases
       SET database_status = 'ACTIVE', migration_version = $1, updated_at = NOW()
       WHERE tenant_database_id = $2`,
      [migrationResult.applied, tenantDatabaseId]
    );

    // ── Step 10: Safe Response (Zero leakage of credentials/passwords) ─────
    succeeded = true;
    return {
      tenant_id: tenantId,
      company_name: companyName,
      domain,
      tenant_status: 'ACTIVE',
      database_status: 'ACTIVE',
      admin: {
        user_id: adminUser.user_id,
        email: adminUser.email,
      },
    };
  } catch (err) {
    console.error('[provisioning] Client provisioning failed:', err.message);

    // Rollback / FAILED status updates in Master DB
    if (tenantId) {
      await masterDb.query(
        `UPDATE tenants SET tenant_status = 'FAILED', updated_at = NOW() WHERE tenant_id = $1`,
        [tenantId]
      ).catch(() => {});
    }

    if (tenantDatabaseId && dbCreated) {
      await masterDb.query(
        `UPDATE tenant_databases SET database_status = 'MIGRATION_FAILED', updated_at = NOW()
         WHERE tenant_database_id = $1`,
        [tenantDatabaseId]
      ).catch(() => {});

      if (CLEANUP_ON_FAILURE && databaseName) {
        await dropDatabase(databaseName);
      }
    }

    // Handle race conditions & PostgreSQL unique constraint violations (23505)
    if (err.code === '23505') {
      const constraint = (err.constraint || err.detail || '').toLowerCase();
      if (constraint.includes('company_code') || constraint.includes('tenant_slug')) {
        throw ApiError.badRequest('Company code already exists', 'DUPLICATE_COMPANY_CODE');
      }
      if (constraint.includes('domain')) {
        throw ApiError.badRequest('Domain already exists', 'DUPLICATE_DOMAIN');
      }
      throw ApiError.badRequest('Duplicate entry detected: ' + (err.detail || err.message), 'DUPLICATE_ENTRY');
    }

    if (err instanceof ApiError) {
      throw err;
    }

    throw ApiError.badRequest(err.message || 'Client provisioning failed', 'PROVISIONING_FAILED');
  } finally {
    if (data.isTest && !succeeded && tenantId) {
      const cleanupQueries = [
        ['DELETE FROM integration_key_lookup WHERE tenant_id = $1', [tenantId]],
        ['DELETE FROM tenant_provider_overrides WHERE tenant_id = $1', [tenantId]],
        ['DELETE FROM provider_account_lookup WHERE tenant_id = $1', [tenantId]],
        ['DELETE FROM tenant_features WHERE tenant_id = $1', [tenantId]],
        ['DELETE FROM tenant_domains WHERE tenant_id = $1', [tenantId]],
        ['DELETE FROM tenant_databases WHERE tenant_id = $1', [tenantId]],
        ['DELETE FROM tenants WHERE tenant_id = $1', [tenantId]]
      ];
      for (const [sql, params] of cleanupQueries) {
        await masterDb.query(sql, params).catch((cleanupError) => {
          console.warn('[provisioning] Test-tenant teardown warning:', cleanupError.message);
        });
      }
    }
  }
}

/**
 * Backward compatibility alias for legacy internal provisioning calls
 */
async function provisionTenant(data) {
  if (data.company_name && data.company_code) {
    return createClientTenant(data);
  }
  // Legacy shape adapter
  const companyName = data.companyName || data.tenantName;
  const companyCode = data.companyCode || (data.tenantSlug || data.slug || 'CORP').toUpperCase();
  const adapted = {
    company_name: companyName,
    company_code: companyCode,
    industry: data.industryType || 'general',
    company_email: data.email || 'admin@' + companyCode.toLowerCase() + '.com',
    company_phone: data.phone || '+919876543210',
    website: data.website || null,
    country: 'India',
    state: null,
    city: null,
    address: null,
    postal_code: null,
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    domain: data.domain || `${companyCode.toLowerCase()}.localhost`,
    admin_first_name: data.adminName || 'Admin',
    admin_last_name: null,
    admin_email: data.email,
    admin_phone: null,
    admin_password: data.password || 'ChangeMe123!',
  };
  return createClientTenant(adapted);
}

module.exports = {
  createClientTenant,
  provisionTenant,
  dropDatabase,
  createTenantPool,
};
