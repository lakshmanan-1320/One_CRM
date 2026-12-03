/**
 * scripts/migrate-master.js
 *
 * Applies all pending migrations from migrations/master/ to the Master Database (Unified_CRM).
 * Migrations are applied in ascending filename order.
 * Tracks applied migrations in schema_migrations table.
 *
 * Usage:
 *   npm run migrate:master
 */

require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const MASTER_DATABASE_URL = process.env.MASTER_DATABASE_URL;
if (!MASTER_DATABASE_URL) {
  console.error('[migrate-master] ERROR: MASTER_DATABASE_URL is not set in .env');
  process.exit(1);
}

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations', 'master');

async function run() {
  const pool = new Pool({ connectionString: MASTER_DATABASE_URL });
  const client = await pool.connect();

  try {
    console.log('[migrate-master] Connected to Master DB:', MASTER_DATABASE_URL.replace(/:\/\/[^@]+@/, '://***@'));

    // Ensure schema_migrations table exists (idempotent bootstrap)
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        migration_id   SERIAL PRIMARY KEY,
        migration_name VARCHAR(255) NOT NULL UNIQUE,
        applied_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Fetch already-applied migrations
    const { rows: applied } = await client.query(
      'SELECT migration_name FROM schema_migrations ORDER BY migration_id'
    );
    const appliedSet = new Set(applied.map((r) => r.migration_name));

    // Discover migration files, sorted ascending
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    if (files.length === 0) {
      console.log('[migrate-master] No migration files found in', MIGRATIONS_DIR);
      return;
    }

    let appliedCount = 0;
    let skippedCount = 0;

    for (const file of files) {
      const migrationName = path.basename(file, '.sql');
      // Older migration files may record the full filename (including .sql),
      // while this runner records the basename without the extension.
      if (appliedSet.has(migrationName) || appliedSet.has(file)) {
        console.log(`[migrate-master]   SKIP  ${file} (already applied)`);
        skippedCount++;
        continue;
      }

      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8').replace(/^\uFEFF/, '');
      console.log(`[migrate-master]  APPLY  ${file} ...`);

      try {
        await client.query('BEGIN');
        await client.query(sql);
        // Record as applied (the SQL file itself may also insert into schema_migrations,
        // this is a safety net in case it doesn't)
        await client.query(
          'INSERT INTO schema_migrations (migration_name) VALUES ($1) ON CONFLICT (migration_name) DO NOTHING',
          [migrationName]
        );
        await client.query('COMMIT');
        console.log(`[migrate-master]    OK   ${file}`);
        appliedCount++;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error(`[migrate-master]  FAIL  ${file}:`, err.message);
        process.exitCode = 1;
        return; // Stop on first failure — don't apply subsequent migrations
      }
    }

    console.log(`\n[migrate-master] Done. Applied: ${appliedCount}, Skipped: ${skippedCount}`);
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('[migrate-master] Unexpected error:', err);
  process.exit(1);
});
