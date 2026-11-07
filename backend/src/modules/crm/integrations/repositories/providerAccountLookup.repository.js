/**
 * backend/src/modules/crm/integrations/repositories/providerAccountLookup.repository.js
 *
 * Repository for Master DB provider_account_lookup table.
 * Used for server-side tenant & integration resolution from external account IDs
 * (e.g., Meta Page ID, WhatsApp Phone Number ID, LinkedIn Ad Account).
 */

const masterDb = require('../../../../infrastructure/masterDb');
const ApiError = require('../../../../common/errors/ApiError');

function handleLookupError(err) {
  if (err.code === '42P01') {
    throw ApiError.internal(
      'Master database schema is missing Release 2 migration 055 (provider_account_lookup pending). Please run master database migrations.',
      'MASTER_SCHEMA_UPGRADE_REQUIRED'
    );
  }
  throw err;
}

async function lookupAccount(providerCode, externalAccountId) {
  if (!providerCode || !externalAccountId) return null;
  const sql = `
    SELECT lookup_id, provider_code, external_account_id, tenant_id, integration_id, metadata, created_at, updated_at
    FROM provider_account_lookup
    WHERE provider_code = $1 AND external_account_id = $2
    LIMIT 1
  `;
  try {
    const { rows } = await masterDb.query(sql, [providerCode, String(externalAccountId)]);
    return rows[0] || null;
  } catch (err) {
    handleLookupError(err);
  }
}

async function registerAccount({ providerCode, externalAccountId, tenantId, integrationId, metadata = {} }) {
  if (!providerCode || !externalAccountId || !tenantId || !integrationId) {
    throw new Error('providerCode, externalAccountId, tenantId, and integrationId are required');
  }
  const sql = `
    INSERT INTO provider_account_lookup (
      provider_code, external_account_id, tenant_id, integration_id, metadata, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, NOW())
    ON CONFLICT (provider_code, external_account_id) DO UPDATE SET
      tenant_id = EXCLUDED.tenant_id,
      integration_id = EXCLUDED.integration_id,
      metadata = EXCLUDED.metadata,
      updated_at = NOW()
    RETURNING *
  `;
  try {
    const { rows } = await masterDb.query(sql, [
      providerCode,
      String(externalAccountId),
      tenantId,
      integrationId,
      JSON.stringify(metadata)
    ]);
    return rows[0];
  } catch (err) {
    handleLookupError(err);
  }
}

async function unregisterAccount(providerCode, externalAccountId) {
  if (!providerCode || !externalAccountId) return false;
  const sql = `
    DELETE FROM provider_account_lookup
    WHERE provider_code = $1 AND external_account_id = $2
    RETURNING lookup_id
  `;
  try {
    const { rowCount } = await masterDb.query(sql, [providerCode, String(externalAccountId)]);
    return rowCount > 0;
  } catch (err) {
    handleLookupError(err);
  }
}

async function unregisterByIntegration(tenantId, integrationId) {
  if (!tenantId || !integrationId) return 0;
  const sql = `
    DELETE FROM provider_account_lookup
    WHERE tenant_id = $1 AND integration_id = $2
  `;
  try {
    const { rowCount } = await masterDb.query(sql, [tenantId, integrationId]);
    return rowCount;
  } catch (err) {
    handleLookupError(err);
  }
}

module.exports = {
  lookupAccount,
  registerAccount,
  unregisterAccount,
  unregisterByIntegration
};
