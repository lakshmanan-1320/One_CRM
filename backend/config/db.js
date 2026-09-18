const { Pool } = require('pg');
const { databaseUrl } = require('./env');

const pool = new Pool({
  connectionString: databaseUrl,
  max: Number(process.env.DB_POOL_MAX || 20),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (err) => console.error('PostgreSQL pool error:', err));

async function query(text, params = []) {
  return pool.query(text, params);
}

async function getClient() {
  return pool.connect();
}

async function tenantQuery({ tenantId, userId, isPlatform = false } = {}, text, params = []) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId || '']);
    await client.query(`SELECT set_config('app.user_id', $1, true)`, [userId || '']);
    await client.query(`SELECT set_config('app.platform_context', $1, true)`, [String(isPlatform)]);
    const result = await client.query(text, params);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function withTransaction(tenantContext, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (tenantContext) {
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantContext.tenantId || '']);
      await client.query(`SELECT set_config('app.user_id', $1, true)`, [tenantContext.userId || '']);
      await client.query(`SELECT set_config('app.platform_context', $1, true)`, [String(tenantContext.isPlatform || false)]);
    }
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

async function health() {
  return query('SELECT 1 AS ok');
}

module.exports = {
  pool,
  query,
  tenantQuery,
  health,
  getClient,
  withTransaction,
};
