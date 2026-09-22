/**
 * src/infrastructure/masterDb.js
 *
 * Singleton pg.Pool for the Master Database (Unified_CRM).
 * Used only for:
 *   - Platform user authentication (Super Admin)
 *   - Tenant metadata resolution (on cache miss)
 *   - Tenant provisioning operations
 *   - Super Admin management APIs
 *
 * This pool is NEVER used for tenant business data queries.
 */

const { Pool } = require('pg');

const MASTER_DATABASE_URL = process.env.MASTER_DATABASE_URL;
if (!MASTER_DATABASE_URL) {
  throw new Error(
    '[masterDb] MASTER_DATABASE_URL is not set. ' +
    'Ensure .env contains MASTER_DATABASE_URL=postgresql://...'
  );
}

const masterPool = new Pool({
  connectionString: MASTER_DATABASE_URL,
  max: Number(process.env.MASTER_DB_POOL_MAX) || 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: process.env.MASTER_DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

masterPool.on('error', (err) => {
  console.error('[masterDb] Pool error:', err.message);
});

/**
 * Execute a query against the Master Database.
 * @param {string} text - SQL query string
 * @param {any[]} [params] - Query parameters
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params = []) {
  return masterPool.query(text, params);
}

/**
 * Get a dedicated client from the Master DB pool.
 * Remember to call client.release() in a finally block.
 * @returns {Promise<import('pg').PoolClient>}
 */
async function getClient() {
  return masterPool.connect();
}

/**
 * Run a callback inside a transaction on the Master DB.
 * @param {function(import('pg').PoolClient): Promise<any>} callback
 * @returns {Promise<any>}
 */
async function withTransaction(callback) {
  const client = await masterPool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function healthCheck() {
  return masterPool.query('SELECT 1 AS ok');
}

async function shutdown() {
  await masterPool.end();
}

module.exports = { query, getClient, withTransaction, healthCheck, shutdown, pool: masterPool };
