/**
 * src/infrastructure/tenant/disposableDatabaseGuard.js
 *
 * Safety checks for TEST tenant provisioning (createClientTenant with isTest).
 * A failed test provisioning deletes the tenant's rows from the Master DB, so
 * it may only run against databases that are clearly disposable.
 *
 * Strict by design: anything that doesn't clearly look like a test database
 * is refused. Normal (non-test) provisioning never calls these.
 */

const ApiError = require('../../common/errors/ApiError');

/** Database name from a postgres connection URL ("postgresql://u:p@host:5432/name?x" -> "name"). */
function databaseNameFromUrl(url) {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, '')) || null;
  } catch {
    return null;
  }
}

/**
 * The Master DB must be a test database: its name contains "test"
 * (e.g. unified_crm_test). Refuses everything else, including a missing URL.
 */
function assertDisposableMasterUrl(url) {
  const name = databaseNameFromUrl(url || '');
  if (!name || !/test/i.test(name)) {
    throw ApiError.badRequest(
      'Test companies can only be created on a test database.',
      'TEST_TENANT_NOT_ALLOWED'
    );
  }
}

/** A test tenant database must be named tenant_test_<letters/digits/underscores>. */
function assertDisposableTenantName(name) {
  if (!/^tenant_test_[a-z0-9_]+$/.test(String(name || ''))) {
    throw ApiError.badRequest(
      `'${name}' is not a test database name (expected tenant_test_...).`,
      'TEST_TENANT_DB_NAME'
    );
  }
}

module.exports = {
  assertDisposableMasterUrl,
  assertDisposableTenantName,
  databaseNameFromUrl,
};
