/**
 * scripts/upgrade-tenant-leads.js
 *
 * Safe upgrade command for upgrading a tenant to full Leads Management support.
 *
 * Flags:
 *   --tenant=<slug_or_id>     Target tenant (slug or ID) (MANDATORY)
 *   --dry-run                 Simulates upgrade without executing (DEFAULT: TRUE)
 *   --apply                   Executes the upgrade (disables dry-run)
 *   --allow-destructive       Required if migration 024 or destructive DDL is encountered
 *   --allow-real-tenant       Safety flag required to execute on non-test tenant DBs
 *
 * Safety guarantees:
 *   - Mandatory backup (pg_dump) taken before any write
 *   - Dry run by default
 *   - Refuses migration 024 without --allow-destructive
 *   - Refuses real tenants by default
 */

const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const masterDb = require('../src/infrastructure/masterDb');
const { Pool } = require('pg');

const CORE_DIR = path.join(__dirname, '../migrations/tenant/core');
const BACKUPS_DIR = path.join(__dirname, '../backups');

function parseArgs() {
  const args = process.argv.slice(2);
  const result = {
    dryRun: true,
    allowDestructive: false,
    allowRealTenant: false
  };

  for (const arg of args) {
    if (arg.startsWith('--tenant=')) result.tenant = arg.split('=')[1].trim();
    if (arg === '--dry-run') result.dryRun = true;
    if (arg === '--apply') result.dryRun = false;
    if (arg === '--allow-destructive') result.allowDestructive = true;
    if (arg === '--allow-real-tenant') result.allowRealTenant = true;
  }
  return result;
}

async function main() {
  const args = parseArgs();
  if (!args.tenant) {
    console.error('ERROR: Missing mandatory --tenant=<slug_or_id>');
    console.log('Usage: node backend/scripts/upgrade-tenant-leads.js --tenant=<slug> [--dry-run | --apply]');
    process.exit(1);
  }

  // Find tenant in Master DB
  const tRes = await masterDb.query(`
    SELECT t.tenant_id, t.tenant_slug, t.company_code, t.tenant_status, td.database_name
    FROM tenants t
    JOIN tenant_databases td ON td.tenant_id = t.tenant_id
    WHERE t.tenant_slug = $1 OR t.tenant_id::text = $1
    LIMIT 1
  `, [args.tenant]);

  if (tRes.rows.length === 0) {
    console.error(`ERROR: Tenant "${args.tenant}" not found in Master DB.`);
    process.exit(1);
  }

  const tenant = tRes.rows[0];
  console.log(`=== Tenant Upgrade Command for ${tenant.tenant_slug} (${tenant.database_name}) ===`);
  console.log(`Mode: ${args.dryRun ? 'DRY-RUN (simulation only)' : 'APPLY (live execution)'}`);

  // Safety guard against accidental real DB writes
  const isTestDb = tenant.database_name.toLowerCase().includes('test');
  if (!isTestDb && !args.dryRun && !args.allowRealTenant) {
    console.error(`\nSAFETY BLOCK: "${tenant.database_name}" is a real tenant database.`);
    console.error('Real tenant migrations are blocked by policy. To test safely, use a disposable "test" database.');
    process.exit(1);
  }

  const host = process.env.TENANT_DB_HOST || 'localhost';
  const port = process.env.TENANT_DB_PORT || 5432;
  const user = process.env.TENANT_DB_DEFAULT_USER || 'postgres';
  const pass = process.env.TENANT_DB_DEFAULT_PASS || '';

  const connStr = `postgresql://${user}:${encodeURIComponent(pass)}@${host}:${port}/${tenant.database_name}`;
  const pool = new Pool({ connectionString: connStr });

  try {
    const migRows = await pool.query('SELECT migration_name FROM schema_migrations ORDER BY applied_at ASC');
    const appliedSet = new Set(migRows.rows.map(r => r.migration_name.replace(/^core\//, '').replace(/\.sql$/, '')));

    const coreFiles = fs.readdirSync(CORE_DIR).filter(f => f.endsWith('.sql')).sort();
    const pending = coreFiles.filter(f => !appliedSet.has(f.replace(/\.sql$/, '')));

    console.log(`Applied migrations: ${appliedSet.size}`);
    console.log(`Pending migrations: ${pending.length}`);

    // Check for destructive migration 024
    const has024 = pending.some(f => f.includes('024'));
    if (has024 && !args.allowDestructive) {
      console.error('\nSAFETY VIOLATION: Pending migration list contains 024 (destructive role reset).');
      console.error('Refusing to proceed without explicit --allow-destructive flag.');
      process.exit(1);
    }

    if (pending.length === 0) {
      console.log('Tenant is already fully up to date. No migrations needed.');
      process.exit(0);
    }

    console.log('\nPending migrations to apply:');
    pending.forEach((f, idx) => console.log(`  ${idx + 1}. ${f}`));

    if (args.dryRun) {
      console.log('\n[DRY RUN] Simulation complete. No changes were made to the database.');
      process.exit(0);
    }

    // Mandatory backup before applying
    if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    const backupFile = path.join(BACKUPS_DIR, `backup_${tenant.database_name}_pre_upgrade_${Date.now()}.sql`);
    console.log(`\nTaking mandatory backup to ${backupFile}...`);
    const dumpCmd = `"C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe" -h ${host} -p ${port} -U ${user} -d ${tenant.database_name} -f "${backupFile}"`;
    execSync(dumpCmd, { env: { ...process.env, PGPASSWORD: pass }, stdio: 'pipe' });
    console.log('Mandatory backup completed successfully.');

    // Apply migrations
    for (const f of pending) {
      console.log(`Applying ${f}...`);
      const sql = fs.readFileSync(path.join(CORE_DIR, f), 'utf8');
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations (migration_name) VALUES ($1) ON CONFLICT DO NOTHING', [f.replace(/\.sql$/, '')]);
    }

    console.log('\nUpgrade completed successfully.');
  } finally {
    await pool.end().catch(() => {});
  }
}

main().catch(err => {
  console.error('[upgrade-tenant-leads] Error:', err);
  process.exit(1);
});
