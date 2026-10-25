/**
 * src/infrastructure/tenant/tenantMigrationRunner.js
 *
 * Migration Runner Service:
 *
 * Reusable APIs:
 *   - runMasterMigrations()
 *   - runCoreTenantMigrations(tenantDatabase)
 *   - runModuleMigrations(tenantDatabase, moduleName)
 *   - runTenantMigrations(tenantDatabase, enabledModules)
 *
 * Principles:
 *   - Detects already-applied migrations using schema_migrations
 *   - Executes only pending migrations in deterministic sorted order
 *   - Records successful migrations atomically per migration
 *   - Stops safely on failure with rollback
 *   - Never runs the same migration twice
 */

require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const MASTER_MIGRATIONS_DIR = path.join(__dirname, '..', '..', '..', 'migrations', 'master');
const TENANT_CORE_DIR = path.join(__dirname, '..', '..', '..', 'migrations', 'tenant', 'core');
const TENANT_MODULES_BASE_DIR = path.join(__dirname, '..', '..', '..', 'migrations', 'tenant', 'modules');

/**
 * Resolves a database name or connection string to a full connection string.
 */
function resolveConnectionString(targetDb) {
  if (!targetDb) {
    throw new Error('Database name or connection string is required');
  }
  if (targetDb.startsWith('postgres://') || targetDb.startsWith('postgresql://')) {
    return targetDb;
  }
  const host = process.env.TENANT_DB_HOST || 'localhost';
  const port = Number(process.env.TENANT_DB_PORT) || 5432;
  const user = process.env.TENANT_DB_DEFAULT_USER || 'postgres';
  const secretRef = process.env.TENANT_DB_SECRET_REF || 'TENANT_DB_DEFAULT_PASS';
  const pass = process.env[secretRef] || process.env.TENANT_DB_DEFAULT_PASS || '';
  return `postgresql://${user}:${encodeURIComponent(pass)}@${host}:${port}/${targetDb}`;
}

/**
 * Executes pending SQL migrations from a directory against a given pool/client.
 *
 * @param {pg.Client} client
 * @param {string} dirPath - Absolute path to migration SQL files
 * @param {string} logPrefix
 * @param {string} [namePrefix=''] - Optional prefix for migration_name key in schema_migrations
 * @returns {Promise<{ success: boolean, applied: number, skipped: number, error?: Error }>}
 */
async function executePendingMigrations(client, dirPath, logPrefix, namePrefix = '') {
  if (!fs.existsSync(dirPath)) {
    console.warn(`${logPrefix} Directory does not exist: ${dirPath}`);
    return { success: true, applied: 0, skipped: 0 };
  }

  // 1. Ensure schema_migrations table exists
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_id   SERIAL PRIMARY KEY,
      migration_name VARCHAR(255) NOT NULL UNIQUE,
      applied_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // 2. Fetch already-applied migrations
  const { rows: appliedRows } = await client.query(
    'SELECT migration_name FROM schema_migrations ORDER BY migration_id'
  );
  const appliedSet = new Set(appliedRows.map((r) => r.migration_name));

  // 3. Read and sort .sql migration files
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (files.length === 0) {
    console.log(`${logPrefix} No migration files found in ${dirPath}`);
    return { success: true, applied: 0, skipped: 0 };
  }

  let appliedCount = 0;
  let skippedCount = 0;

  // 4. Apply each pending migration inside a dedicated transaction
  for (const file of files) {
    const rawName = path.basename(file, '.sql');
    const migrationName = namePrefix ? `${namePrefix}/${rawName}` : rawName;

    // Check if already applied (check both with and without prefix for backward compat)
    if (appliedSet.has(migrationName) || appliedSet.has(rawName)) {
      console.log(`${logPrefix}   SKIP  ${file}`);
      skippedCount++;
      continue;
    }

    const filePath = path.join(dirPath, file);
    const sql = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    console.log(`${logPrefix}  APPLY  ${file} ...`);

    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (migration_name) VALUES ($1) ON CONFLICT (migration_name) DO NOTHING',
        [migrationName]
      );
      await client.query('COMMIT');
      console.log(`${logPrefix}    OK   ${file}`);
      appliedCount++;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(`${logPrefix}  FAIL  ${file}: ${err.message}`);
      return { success: false, applied: appliedCount, skipped: skippedCount, error: err };
    }
  }

  return { success: true, applied: appliedCount, skipped: skippedCount };
}

/**
 * 1. Run Master DB migrations on Unified_CRM
 */
async function runMasterMigrations() {
  const masterUrl = process.env.MASTER_DATABASE_URL;
  if (!masterUrl) {
    throw new Error('MASTER_DATABASE_URL is not set in .env');
  }

  const pool = new Pool({ connectionString: masterUrl, max: 2, connectionTimeoutMillis: 10000 });
  const client = await pool.connect();
  const prefix = '[migrate-master]';

  try {
    console.log(`${prefix} Starting Master DB migrations...`);
    const result = await executePendingMigrations(client, MASTER_MIGRATIONS_DIR, prefix);
    if (!result.success) {
      throw result.error || new Error('Master DB migration failed');
    }
    console.log(`${prefix} Complete. Applied: ${result.applied}, Skipped: ${result.skipped}`);
    return result;
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}

/**
 * 2. Run all Core Tenant migrations on a specific tenant DB
 * @param {string} tenantDatabase - Database name or connection string
 */
async function runCoreTenantMigrations(tenantDatabase) {
  const connectionString = resolveConnectionString(tenantDatabase);
  const dbName = connectionString.split('/').pop().split('?')[0];
  const prefix = `[migrate-core (${dbName})]`;

  const pool = new Pool({ connectionString, max: 2, connectionTimeoutMillis: 10000 });
  const client = await pool.connect();

  try {
    console.log(`${prefix} Running Core Tenant migrations...`);
    const result = await executePendingMigrations(client, TENANT_CORE_DIR, prefix, 'core');
    if (!result.success) {
      throw result.error || new Error(`Core tenant migration failed on ${dbName}`);
    }
    console.log(`${prefix} Core migrations complete. Applied: ${result.applied}, Skipped: ${result.skipped}`);
    return result;
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}

/**
 * 3. Run migrations for a single module on a specific tenant DB
 * @param {string} tenantDatabase - Database name or connection string
 * @param {string} moduleName - e.g. "education", "bfsi", "fmcg", "helpdesk"
 */
async function runModuleMigrations(tenantDatabase, moduleName) {
  const normalizedModule = String(moduleName || '').toLowerCase().trim();
  const moduleDir = path.join(TENANT_MODULES_BASE_DIR, normalizedModule);

  if (!fs.existsSync(moduleDir)) {
    throw new Error(`Module migration directory not found: ${normalizedModule} at ${moduleDir}`);
  }

  const connectionString = resolveConnectionString(tenantDatabase);
  const dbName = connectionString.split('/').pop().split('?')[0];
  const prefix = `[migrate-module:${normalizedModule} (${dbName})]`;

  const pool = new Pool({ connectionString, max: 2, connectionTimeoutMillis: 10000 });
  const client = await pool.connect();

  try {
    console.log(`${prefix} Running module [${normalizedModule}] migrations...`);
    const result = await executePendingMigrations(client, moduleDir, prefix, normalizedModule);
    if (!result.success) {
      throw result.error || new Error(`Module [${normalizedModule}] migration failed on ${dbName}`);
    }
    console.log(`${prefix} Complete. Applied: ${result.applied}, Skipped: ${result.skipped}`);
    return result;
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}

/**
 * 4. Run Core + all specified module migrations on a tenant DB
 * @param {string} tenantDatabase - Database name or connection string
 * @param {string[]} [enabledModules=[]] - e.g. ["education", "helpdesk"]
 */
async function runTenantMigrations(tenantDatabase, enabledModules = []) {
  const connectionString = resolveConnectionString(tenantDatabase);
  const dbName = connectionString.split('/').pop().split('?')[0];
  console.log(`[migrate-tenant (${dbName})] Starting full tenant migrations... Modules: [${enabledModules.join(', ')}]`);

  // 1. Run Core migrations first
  const coreResult = await runCoreTenantMigrations(connectionString);
  let totalApplied = coreResult.applied;
  let totalSkipped = coreResult.skipped;
  const moduleResults = {};

  // 2. Run selected module migrations in order
  for (const mod of enabledModules) {
    if (!mod) continue;
    const modResult = await runModuleMigrations(connectionString, mod);
    totalApplied += modResult.applied;
    totalSkipped += modResult.skipped;
    moduleResults[mod] = modResult;
  }

  console.log(`[migrate-tenant (${dbName})] All migrations complete. Total applied: ${totalApplied}, Total skipped: ${totalSkipped}`);
  return {
    success: true,
    applied: totalApplied,
    skipped: totalSkipped,
    core: coreResult,
    modules: moduleResults,
  };
}

/**
 * Backward-compatibility shim for applyTenantMigrations
 */
async function applyTenantMigrations(connectionString, label = '', enabledModules = []) {
  try {
    const result = await runTenantMigrations(connectionString, enabledModules);
    return result;
  } catch (err) {
    return { success: false, applied: 0, skipped: 0, error: err };
  }
}

module.exports = {
  runMasterMigrations,
  runCoreTenantMigrations,
  runModuleMigrations,
  runTenantMigrations,
  applyTenantMigrations,
};
