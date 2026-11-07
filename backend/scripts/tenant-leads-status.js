/**
 * scripts/tenant-leads-status.js
 *
 * Read-only status inspection script for existing tenants.
 * Inspects:
 *   - Schema migration version / applied migrations
 *   - Missing migrations for Leads Management (041, 042, 044, 045)
 *   - Leads module support level: FULL, LEGACY_CRUD_ONLY, or NOT_PROVISIONED
 *
 * Usage:
 *   node backend/scripts/tenant-leads-status.js
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const masterDb = require('../src/infrastructure/masterDb');
const { Pool } = require('pg');

const CORE_DIR = path.join(__dirname, '../migrations/tenant/core');

async function getCoreMigrationFiles() {
  if (!fs.existsSync(CORE_DIR)) return [];
  return fs.readdirSync(CORE_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();
}

async function inspectTenant(tenant) {
  const host = process.env.TENANT_DB_HOST || 'localhost';
  const port = process.env.TENANT_DB_PORT || 5432;
  const user = process.env.TENANT_DB_DEFAULT_USER || 'postgres';
  const pass = process.env.TENANT_DB_DEFAULT_PASS || '';

  const connStr = `postgresql://${user}:${encodeURIComponent(pass)}@${host}:${port}/${tenant.database_name}`;
  const pool = new Pool({ connectionString: connStr, connectionTimeoutMillis: 3000 });

  try {
    const migRows = await pool.query('SELECT migration_name FROM schema_migrations ORDER BY applied_at ASC');
    const appliedSet = new Set(migRows.rows.map(r => r.migration_name.replace(/^core\//, '').replace(/\.sql$/, '')));

    const coreFiles = await getCoreMigrationFiles();
    const missingCore = coreFiles
      .map(f => f.replace(/\.sql$/, ''))
      .filter(f => !appliedSet.has(f));

    // Check leads columns
    const colRes = await pool.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'leads'
    `);
    const leadColumns = new Set(colRes.rows.map(r => r.column_name));
    const has041Columns = leadColumns.has('business_type') && leadColumns.has('capture_method');

    // Check assignment rules table
    const tableRes = await pool.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ('lead_assignment_rules', 'lead_assignment_history')
    `);
    const tables = new Set(tableRes.rows.map(r => r.table_name));
    const hasRules = tables.has('lead_assignment_rules');

    let leadsSupport = 'NOT_PROVISIONED';
    if (leadColumns.size > 0) {
      leadsSupport = (has041Columns && hasRules) ? 'FULL' : 'LEGACY_CRUD_ONLY';
    }

    return {
      tenant_slug: tenant.tenant_slug,
      company_code: tenant.company_code,
      database: tenant.database_name,
      status: tenant.tenant_status,
      applied_migrations_count: appliedSet.size,
      missing_core_migrations_count: missingCore.length,
      has_041: appliedSet.has('041_leads_management_expansion'),
      has_044: appliedSet.has('044_align_lead_source_catalog'),
      has_045: appliedSet.has('045_add_lead_management_permissions'),
      has_046: appliedSet.has('046_top_up_lead_sources'),
      has_047: appliedSet.has('047_create_lead_form_customization'),
      has_048: appliedSet.has('048_align_form_permissions_and_locks'),
      has_049: appliedSet.has('049_cleanup_legacy_form_permission'),
      has_050: appliedSet.has('050_create_lead_integrations_framework'),
      has_051: appliedSet.has('051_create_integration_connections_and_sync'),
      has_052: appliedSet.has('052_add_meta_google_ads_configs'),
      has_053: appliedSet.has('053_lead_management_features'),
      leads_support_level: leadsSupport
    };
  } catch (err) {
    return {
      tenant_slug: tenant.tenant_slug,
      company_code: tenant.company_code,
      database: tenant.database_name,
      status: tenant.tenant_status,
      error: err.message,
      leads_support_level: 'UNREACHABLE'
    };
  } finally {
    await pool.end().catch(() => {});
  }
}

async function main() {
  console.log('=== Tenant Leads & Migration Status Report (Read-Only) ===');
  const res = await masterDb.query(`
    SELECT t.tenant_id, t.tenant_slug, t.company_code, t.tenant_status, td.database_name
    FROM tenants t
    JOIN tenant_databases td ON td.tenant_id = t.tenant_id
    ORDER BY t.created_at
  `);

  const results = [];
  for (const t of res.rows) {
    results.push(await inspectTenant(t));
  }

  console.table(results);
  process.exit(0);
}

main().catch(err => {
  console.error('[tenant-leads-status] Error:', err);
  process.exit(1);
});
