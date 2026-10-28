/**
 * src/config/leads.config.js
 *
 * Single source of truth for Leads operational limits.
 * Default values can be overridden via environment variables.
 */

module.exports = {
  defaultPageSize: parseInt(process.env.LEADS_DEFAULT_PAGE_SIZE, 10) || 25,
  maxPageSize: parseInt(process.env.LEADS_MAX_PAGE_SIZE, 10) || 200,
  maxImportBatchSize: parseInt(process.env.LEADS_MAX_IMPORT_BATCH_SIZE, 10) || 100,
  maxDuplicateMatches: parseInt(process.env.LEADS_MAX_DUPLICATE_MATCHES, 10) || 10,
};
