/**
 * src/infrastructure/tenant/TenantResolver.js
 *
 * Responsibility: "Which tenant is this request for?"
 *
 * Resolves a domain/hostname → tenant_id and tenant metadata.
 * Does NOT create or manage database connection pools (that is TenantConnectionManager's job).
 *
 * Resolution flow:
 *   1. Extract and normalise hostname from req.headers.host (strip port, lowercase)
 *   2. Check domainCache → return cached tenant_id if hit
 *   3. Cache miss → query Master DB tenant_domains + tenants
 *   4. Populate domainCache and metadataCache
 *   5. Return { tenant_id, tenant_status, tenant_slug, ... }
 *
 * Works for both production (clienta.yourcrm.com) and local dev (clienta.localhost:5000).
 */

const masterDb = require('../masterDb');
const cache = require('../cache/tenantMetadataCache');

/**
 * Normalises the hostname from req.headers.host.
 * Strips port number, lowercases, trims whitespace.
 * "clienta.localhost:5000" → "clienta.localhost"
 * "clienta.yourcrm.com"   → "clienta.yourcrm.com"
 */
function normaliseHost(host) {
  if (!host) return null;
  return host.split(':')[0].toLowerCase().trim();
}

/**
 * Resolves tenant metadata from domain.
 *
 * @param {string} domain - Normalised hostname (no port).
 * @returns {Promise<{
 *   tenant_id: string,
 *   tenant_status: string,
 *   tenant_slug: string,
 *   database_name: string,
 *   database_host: string,
 *   database_port: number,
 *   database_secret_reference: string,
 *   database_status: string,
 * }>}
 * @throws {Error} INVALID_DOMAIN | TENANT_NOT_FOUND | TENANT_SUSPENDED | TENANT_DISABLED | TENANT_FAILED | DATABASE_UNAVAILABLE
 */
async function resolveByDomain(domain) {
  // 1. Check domainCache for quick tenant_id lookup
  const cached = cache.getDomainEntry(domain);
  if (cached) {
    // Verify tenant metadata is also cached (it should be after the first hit)
    const meta = cache.getMetadataEntry(cached.tenant_id);
    if (meta) return meta;
    // domain entry present but metadata evicted — fall through to DB
  }


  // 2. Cache miss — query Master DB
  let rows;

  if (process.env.NODE_ENV !== 'production' && domain.toLowerCase().endsWith('.localhost')) {
    // Local development: resolve azo101.localhost using tenant_slug = 'azo101'
    const tenantSlug = domain.slice(0, -'.localhost'.length).toLowerCase();

    // Only accept a single slug before .localhost
    if (!tenantSlug || tenantSlug.includes('.')) {
      const err = new Error('Invalid tenant domain.');
      err.code = 'INVALID_TENANT_DOMAIN';
      throw err;
    }

    const result = await masterDb.query(
      `SELECT
         t.tenant_id,
         t.tenant_slug,
         t.tenant_status,
         NULL AS domain,
         td_db.database_name,
         td_db.database_host,
         td_db.database_port,
         td_db.database_secret_reference,
         td_db.database_status
       FROM tenants t
       LEFT JOIN tenant_databases td_db ON td_db.tenant_id = t.tenant_id
       WHERE LOWER(t.tenant_slug) = $1
       LIMIT 1`,
      [tenantSlug]
    );

    rows = result.rows;
  } else {
    // Production: resolve the exact registered domain
    const result = await masterDb.query(
      `SELECT
         t.tenant_id,
         t.tenant_slug,
         t.tenant_status,
         td_dom.domain,
         td_db.database_name,
         td_db.database_host,
         td_db.database_port,
         td_db.database_secret_reference,
         td_db.database_status
       FROM tenant_domains td_dom
       JOIN tenants t ON t.tenant_id = td_dom.tenant_id
       LEFT JOIN tenant_databases td_db ON td_db.tenant_id = t.tenant_id
       WHERE LOWER(td_dom.domain) = LOWER($1)
         AND td_dom.domain_status = 'active'
       LIMIT 1`,
      [domain]
    );

    rows = result.rows;
  }


  if (rows.length === 0) {
    const err = new Error('Invalid tenant domain.');
    err.code = 'INVALID_TENANT_DOMAIN';
    throw err;
  }

  const row = rows[0];

  // 3. Validate tenant status — must be ACTIVE
  if (row.tenant_status !== 'ACTIVE') {
    const err = new Error('This workspace is currently unavailable.');
    err.code = 'TENANT_UNAVAILABLE';
    throw err;
  }

  // 4. Validate database status — must be ACTIVE
  if (!row.database_name || row.database_status !== 'ACTIVE') {
    const err = new Error('This workspace is currently unavailable.');
    err.code = 'TENANT_UNAVAILABLE';
    throw err;
  }


  // 5. Populate both cache stores
  const metadata = {
    tenant_id: row.tenant_id,
    tenant_slug: row.tenant_slug,
    tenant_status: row.tenant_status,
    database_name: row.database_name,
    database_host: row.database_host,
    database_port: row.database_port,
    database_secret_reference: row.database_secret_reference,
    database_status: row.database_status,
  };

  cache.setDomainEntry(domain, { tenant_id: row.tenant_id });
  cache.setMetadataEntry(row.tenant_id, metadata);

  return metadata;
}

/**
 * Resolves tenant metadata directly by tenant_id.
 * Uses metadata cache; falls back to Master DB query.
 *
 * @param {string} tenantId
 * @returns {Promise<object>} same shape as resolveByDomain
 */
async function resolveById(tenantId) {
  const cached = cache.getMetadataEntry(tenantId);
  if (cached) return cached;

  const { rows } = await masterDb.query(
    `SELECT
       t.tenant_id,
       t.tenant_slug,
       t.tenant_status,
       td.database_name,
       td.database_host,
       td.database_port,
       td.database_secret_reference,
       td.database_status
     FROM tenants t
     LEFT JOIN tenant_databases td ON td.tenant_id = t.tenant_id
     WHERE t.tenant_id = $1
     LIMIT 1`,
    [tenantId]
  );

  if (rows.length === 0) {
    const err = new Error(`Tenant not found: ${tenantId}`);
    err.code = 'TENANT_NOT_FOUND';
    throw err;
  }

  const row = rows[0];
  const metadata = {
    tenant_id: row.tenant_id,
    tenant_slug: row.tenant_slug,
    tenant_status: row.tenant_status,
    database_name: row.database_name,
    database_host: row.database_host,
    database_port: row.database_port,
    database_secret_reference: row.database_secret_reference,
    database_status: row.database_status,
  };

  cache.setMetadataEntry(tenantId, metadata);
  return metadata;
}

module.exports = { resolveByDomain, resolveById, normaliseHost };
