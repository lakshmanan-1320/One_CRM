/**
 * config/db.js
 *
 * Backward-compatibility shim.
 *
 * Old modules that import from config/db.js will continue to work.
 * All calls are forwarded to the new masterDb singleton.
 *
 * Note: tenantQuery() is DEPRECATED in the new architecture.
 * Tenant queries should use req.tenantPool directly.
 * This shim exists only to prevent breaking existing modules during migration.
 */

const masterDb = require('../src/infrastructure/masterDb');

async function query(text, params = []) {
  return masterDb.query(text, params);
}

async function getClient() {
  return masterDb.getClient();
}

/**
 * @deprecated Use req.tenantPool.query() for tenant DB queries.
 * This is a compatibility shim only — it still executes against Master DB.
 */
async function tenantQuery(_context, text, params = []) {
  return masterDb.query(text, params);
}

async function withTransaction(tenantContext, callback) {
  return masterDb.withTransaction(callback);
}

async function health() {
  return masterDb.healthCheck();
}

module.exports = {
  pool: masterDb.pool,
  query,
  tenantQuery,
  health,
  getClient,
  withTransaction,
};
