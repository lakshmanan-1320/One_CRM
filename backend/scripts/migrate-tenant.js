/**
 * scripts/migrate-tenant.js
 *
 * CLI wrapper around tenantMigrationRunner.
 * Applies all pending tenant migrations to a SINGLE named tenant database.
 *
 * Usage:
 *   npm run migrate:tenant -- --db=tenant_8f7c3e21
 *   node scripts/migrate-tenant.js --url=postgresql://user:pass@host:5432/tenant_8f7c3e21
 */

require('dotenv').config();
const { applyTenantMigrations } = require('../src/infrastructure/tenant/tenantMigrationRunner');

function parseArgs() {
  const args = process.argv.slice(2);
  const result = {};
  for (const arg of args) {
    const [key, value] = arg.replace(/^--/, '').split('=');
    result[key] = value;
  }
  return result;
}

async function main() {
  const args = parseArgs();

  let connectionString;

  if (args.url) {
    connectionString = args.url;
  } else if (args.db) {
    const host = process.env.TENANT_DB_HOST || 'localhost';
    const port = process.env.TENANT_DB_PORT || 5432;
    const user = process.env.TENANT_DB_DEFAULT_USER;
    const pass = process.env.TENANT_DB_DEFAULT_PASS;
    if (!user || !pass) {
      console.error('[migrate-tenant] ERROR: TENANT_DB_DEFAULT_USER and TENANT_DB_DEFAULT_PASS must be set');
      process.exit(1);
    }
    connectionString = `postgresql://${user}:${encodeURIComponent(pass)}@${host}:${port}/${args.db}`;
  } else {
    console.error('[migrate-tenant] Usage: node scripts/migrate-tenant.js --db=<database_name>');
    console.error('                        node scripts/migrate-tenant.js --url=<connection_string>');
    process.exit(1);
  }

  const modules = args.modules ? args.modules.split(',').map((s) => s.trim()) : [];
  const result = await applyTenantMigrations(connectionString, args.db || '', modules);
  if (!result.success) {
    console.error('[migrate-tenant] Migration failed:', result.error?.message || 'Unknown migration error');
  }
  process.exit(result.success ? 0 : 1);
}

main().catch((err) => {
  console.error('[migrate-tenant] Unexpected error:', err);
  process.exit(1);
});
