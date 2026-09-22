/**
 * src/infrastructure/tenant/TenantConnectionManager.js
 *
 * Responsibility: "How do I get a connection pool to that tenant's DB?"
 *
 * Maintains a bounded Map<tenant_id, pg.Pool> of active tenant database pools.
 * Does NOT do domain resolution or cache management (that is TenantResolver's job).
 *
 * Pool lifecycle:
 *   - Created on first request for a tenant (lazy initialisation)
 *   - Keyed by tenant_id
 *   - Subject to pool max, idle timeout, connection timeout, query timeout
 *   - Cleaned up on gracefulShutdown()
 */

const { Pool } = require('pg');

// Pool configuration from environment
const POOL_MAX = Number(process.env.TENANT_DB_POOL_MAX) || 10;
const POOL_IDLE_TIMEOUT = Number(process.env.TENANT_DB_IDLE_TIMEOUT) || 30000;
const POOL_CONNECTION_TIMEOUT = Number(process.env.TENANT_DB_CONNECTION_TIMEOUT) || 5000;

// Internal pool registry
// Map<tenant_id (string), pg.Pool>
const pools = new Map();

/**
 * Resolves the actual database password from the secret reference.
 *
 * In local development: reads process.env[secretRef] or falls back to TENANT_DB_DEFAULT_PASS.
 * In production: this would call a Vault or AWS Secrets Manager SDK.
 *
 * @param {string} secretRef - The database_secret_reference value from tenant_databases
 * @returns {string} The actual database password
 */
function resolveCredential(secretRef) {
  const password = process.env[secretRef] || process.env.TENANT_DB_DEFAULT_PASS;
  if (!password) {
    throw new Error(
      `Cannot resolve database credential for reference "${secretRef}". ` +
      `Set environment variable "${secretRef}" or TENANT_DB_DEFAULT_PASS.`
    );
  }
  return password;
}

/**
 * Builds a connection string from tenant database metadata.
 *
 * @param {object} tenantMeta - From TenantResolver: { database_name, database_host, database_port, database_secret_reference }
 * @returns {string} PostgreSQL connection string
 */
function buildConnectionString(tenantMeta) {
  const user = process.env.TENANT_DB_DEFAULT_USER;
  if (!user) {
    throw new Error('TENANT_DB_DEFAULT_USER is not set in .env');
  }
  const password = resolveCredential(tenantMeta.database_secret_reference);
  const { database_host, database_port, database_name } = tenantMeta;
  return `postgresql://${user}:${encodeURIComponent(password)}@${database_host}:${database_port}/${database_name}`;
}

/**
 * Gets or creates a bounded pg.Pool for the given tenant.
 *
 * @param {string} tenantId - The tenant's UUID (used as pool key)
 * @param {object} tenantMeta - From TenantResolver (must include DB connection fields)
 * @returns {pg.Pool}
 */
function getTenantPool(tenantId, tenantMeta) {
  if (pools.has(tenantId)) {
    return pools.get(tenantId);
  }

  const connectionString = buildConnectionString(tenantMeta);

  const pool = new Pool({
    connectionString,
    max: POOL_MAX,
    idleTimeoutMillis: POOL_IDLE_TIMEOUT,
    connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT,
    ssl: process.env.TENANT_DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  pool.on('error', (err) => {
    console.error(`[TenantConnectionManager] Pool error for tenant ${tenantId}:`, err.message);
  });

  pools.set(tenantId, pool);
  return pool;
}

/**
 * Removes and closes the pool for a specific tenant.
 * Call when a tenant is deprovisioned or their database config changes.
 *
 * @param {string} tenantId
 */
async function evictPool(tenantId) {
  const pool = pools.get(tenantId);
  if (pool) {
    pools.delete(tenantId);
    try {
      await pool.end();
    } catch (err) {
      console.warn(`[TenantConnectionManager] Error closing pool for tenant ${tenantId}:`, err.message);
    }
  }
}

/**
 * Gracefully closes all tenant pools.
 * Call on application shutdown (SIGTERM / SIGINT).
 */
async function gracefulShutdown() {
  console.log(`[TenantConnectionManager] Closing ${pools.size} tenant pool(s)...`);
  const closePromises = [];
  for (const [tenantId, pool] of pools.entries()) {
    closePromises.push(
      pool.end().catch((err) =>
        console.warn(`[TenantConnectionManager] Error closing pool for ${tenantId}:`, err.message)
      )
    );
  }
  await Promise.all(closePromises);
  pools.clear();
  console.log('[TenantConnectionManager] All tenant pools closed.');
}

function getPoolStats() {
  const stats = {};
  for (const [tenantId, pool] of pools.entries()) {
    stats[tenantId] = {
      totalCount: pool.totalCount,
      idleCount: pool.idleCount,
      waitingCount: pool.waitingCount,
    };
  }
  return stats;
}

module.exports = { getTenantPool, evictPool, gracefulShutdown, getPoolStats };
