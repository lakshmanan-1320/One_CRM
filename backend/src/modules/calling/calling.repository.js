/**
 * src/modules/calling/calling.repository.js
 *
 * Facade aggregating all calling data access repositories.
 * Keeps a single, unified interface with zero breaking changes for callers.
 *
 * Underlying repositories:
 *   - ./repositories/callingPlatform.repository: Master DB entities (Accounts, Lines, Sessions, OAuth)
 *   - ./repositories/callingTenant.repository: Tenant DB entities (Calls, Leads, Transfers, Logs)
 */

module.exports = require('./repositories');
