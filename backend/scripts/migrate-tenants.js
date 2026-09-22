/**
 * scripts/migrate-tenants.js
 *
 * Applies pending tenant migrations to ALL provisioned tenant databases.
 *
 * Migration scope:
 *   ACTIVE      → ✅ always migrated
 *   SUSPENDED   → ✅ migrated (schema stays current regardless of billing status)
 *   DISABLED    → ✅ migrated (schema stays current)
 *   PROVISIONING → ❌ skipped (database may not be ready)
 *   FAILED       → ❌ skipped (database state is unknown)
 *
 * Usage:
 *   npm run migrate:tenants
 *   node scripts/migrate-tenants.js --include-failed   (explicit recovery mode)
 */

require('dotenv').config();
const { Pool } = require('pg');
const { applyTenantMigrations } = require('../src/infrastructure/tenant/tenantMigrationRunner');

const MASTER_DATABASE_URL = process.env.MASTER_DATABASE_URL;
if (!MASTER_DATABASE_URL) {
  console.error('[migrate-tenants] ERROR: MASTER_DATABASE_URL is not set in .env');
  process.exit(1);
}

const args = process.argv.slice(2);
const INCLUDE_FAILED = args.includes('--include-failed');

const MIGRATABLE_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED'];
if (INCLUDE_FAILED) {
  MIGRATABLE_STATUSES.push('FAILED');
  console.warn('[migrate-tenants] ⚠️  Recovery mode: including FAILED tenant databases');
}

function resolveConnectionString(row) {
  // Resolve actual credential from the environment using the secret reference key.
  // In production this would query a secret manager; in development it uses env vars.
  const secretRef = row.database_secret_reference;
  const password = process.env[secretRef] || process.env.TENANT_DB_DEFAULT_PASS;

  if (!password) {
    throw new Error(
      `Cannot resolve credential for secret_reference="${secretRef}". ` +
      `Set env var "${secretRef}" or TENANT_DB_DEFAULT_PASS.`
    );
  }

  const user = process.env.TENANT_DB_DEFAULT_USER;
  if (!user) {
    throw new Error('TENANT_DB_DEFAULT_USER is not set in .env');
  }

  return `postgresql://${user}:${encodeURIComponent(password)}@${row.database_host}:${row.database_port}/${row.database_name}`;
}

async function run() {
  const masterPool = new Pool({ connectionString: MASTER_DATABASE_URL });

  let tenants;
  try {
    const statusList = MIGRATABLE_STATUSES.map((_, i) => `$${i + 1}`).join(', ');
    const { rows } = await masterPool.query(
      `SELECT
         t.tenant_id,
         t.tenant_name,
         t.tenant_slug,
         t.tenant_status,
         t.industry_type,
         td.database_name,
         td.database_host,
         td.database_port,
         td.database_secret_reference,
         td.database_status,
         td.tenant_database_id
       FROM tenants t
       JOIN tenant_databases td ON td.tenant_id = t.tenant_id
       WHERE t.tenant_status IN (${statusList})
       ORDER BY t.created_at`,
      MIGRATABLE_STATUSES
    );
    tenants = rows;
  } catch (err) {
    console.error('[migrate-tenants] Failed to query Master DB:', err.message);
    await masterPool.end();
    process.exit(1);
  }

  console.log(`[migrate-tenants] Found ${tenants.length} tenant(s) to migrate.`);
  if (tenants.length === 0) {
    await masterPool.end();
    return;
  }

  const results = [];

  for (const tenant of tenants) {
    console.log(`\n[migrate-tenants] ── ${tenant.tenant_slug} (${tenant.tenant_status}) ──`);
    console.log(`[migrate-tenants]    DB: ${tenant.database_name} on ${tenant.database_host}:${tenant.database_port}`);

    let connectionString;
    try {
      connectionString = resolveConnectionString(tenant);
    } catch (err) {
      console.error(`[migrate-tenants]  SKIP  ${tenant.tenant_slug}: ${err.message}`);
      results.push({ slug: tenant.tenant_slug, status: 'CREDENTIAL_ERROR', error: err.message });
      continue;
    }

    const enabledModules = tenant.industry_type && ['education', 'bfsi', 'fmcg', 'helpdesk'].includes(tenant.industry_type.toLowerCase())
      ? [tenant.industry_type.toLowerCase()]
      : [];

    const result = await applyTenantMigrations(connectionString, tenant.tenant_slug, enabledModules);

    if (!result.success) {
      // Update database_status to MIGRATION_FAILED in Master DB
      try {
        await masterPool.query(
          `UPDATE tenant_databases SET database_status = 'MIGRATION_FAILED', updated_at = NOW()
           WHERE tenant_database_id = $1`,
          [tenant.tenant_database_id]
        );
        console.error(`[migrate-tenants]  FAILED  ${tenant.tenant_slug} — database_status set to MIGRATION_FAILED`);
      } catch (updateErr) {
        console.error(`[migrate-tenants]  Could not update database_status:`, updateErr.message);
      }
      results.push({ slug: tenant.tenant_slug, status: 'FAILED', error: result.error?.message });
    } else {
      // Update migration_version in Master DB (high-level summary)
      try {
        await masterPool.query(
          `UPDATE tenant_databases
           SET database_status = 'ACTIVE', migration_version = migration_version + $1, updated_at = NOW()
           WHERE tenant_database_id = $2`,
          [result.applied, tenant.tenant_database_id]
        );
      } catch (updateErr) {
        console.warn(`[migrate-tenants]  Could not update migration_version:`, updateErr.message);
      }
      results.push({ slug: tenant.tenant_slug, status: 'OK', applied: result.applied });
    }
  }

  await masterPool.end();

  // ── Summary Report ────────────────────────────────────────────────────────
  console.log('\n[migrate-tenants] ════════════ SUMMARY ════════════');
  let exitCode = 0;
  for (const r of results) {
    if (r.status === 'OK') {
      console.log(`  ✅  ${r.slug}  →  ${r.applied} migration(s) applied`);
    } else if (r.status === 'FAILED' || r.status === 'CREDENTIAL_ERROR') {
      console.log(`  ❌  ${r.slug}  →  ${r.status}: ${r.error}`);
      exitCode = 1;
    }
  }
  console.log('[migrate-tenants] ═══════════════════════════════════\n');

  process.exit(exitCode);
}

run().catch((err) => {
  console.error('[migrate-tenants] Unexpected error:', err);
  process.exit(1);
});
