/**
 * src/infrastructure/cache/tenantMetadataCache.js
 *
 * In-memory TTL cache for tenant metadata.
 * Prevents the Master DB from being queried on every request.
 *
 * Two cache stores:
 *   domainCache   : domain (string) → { tenant_id, tenant_status, tenant_slug }
 *   metadataCache : tenant_id       → { database_name, database_host, database_port,
 *                                        database_secret_reference, database_status,
 *                                        tenant_status, tenant_slug }
 *
 * TTL (time-to-live) is set via TENANT_CACHE_TTL_SECONDS (default: 300 seconds).
 * Cache is invalidated explicitly when Super Admin changes tenant/domain config.
 */

const TTL_MS = (Number(process.env.TENANT_CACHE_TTL_SECONDS) || 300) * 1000;

// { key → { value, expiresAt } }
const domainCache = new Map();
const metadataCache = new Map();

function isExpired(entry) {
  return Date.now() > entry.expiresAt;
}

// ── Domain Cache ─────────────────────────────────────────────────────────────

function getDomainEntry(domain) {
  const entry = domainCache.get(domain);
  if (!entry || isExpired(entry)) {
    domainCache.delete(domain);
    return null;
  }
  return entry.value;
}

function setDomainEntry(domain, value) {
  domainCache.set(domain, { value, expiresAt: Date.now() + TTL_MS });
}

function invalidateDomain(domain) {
  domainCache.delete(domain);
}

// ── Metadata Cache ────────────────────────────────────────────────────────────

function getMetadataEntry(tenantId) {
  const entry = metadataCache.get(tenantId);
  if (!entry || isExpired(entry)) {
    metadataCache.delete(tenantId);
    return null;
  }
  return entry.value;
}

function setMetadataEntry(tenantId, value) {
  metadataCache.set(tenantId, { value, expiresAt: Date.now() + TTL_MS });
}

function invalidateTenant(tenantId) {
  metadataCache.delete(tenantId);
}

/**
 * Invalidate all cache entries for a tenant.
 * Call this after Super Admin updates a tenant's status, domains, or database config.
 */
function invalidateAll(tenantId) {
  invalidateTenant(tenantId);
  // Also remove any domain entries that pointed to this tenant
  for (const [domain, entry] of domainCache.entries()) {
    if (entry.value && entry.value.tenant_id === tenantId) {
      domainCache.delete(domain);
    }
  }
}

function getCacheStats() {
  return {
    domainEntries: domainCache.size,
    metadataEntries: metadataCache.size,
    ttlSeconds: TTL_MS / 1000,
  };
}

module.exports = {
  getDomainEntry,
  setDomainEntry,
  invalidateDomain,
  getMetadataEntry,
  setMetadataEntry,
  invalidateTenant,
  invalidateAll,
  getCacheStats,
};
