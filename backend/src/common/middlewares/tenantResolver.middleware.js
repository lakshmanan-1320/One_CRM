/**
 * src/common/middlewares/tenantResolver.middleware.js
 *
 * Middleware: Extracts and normalises hostname from req.headers.host,
 * resolves tenant metadata via TenantResolver (cache-first), and attaches
 * tenant context to req.tenantMeta.
 *
 * Sets on req:
 *   req.tenantId    {string}  - The resolved tenant UUID
 *   req.tenantMeta  {object}  - Full tenant metadata including DB config
 *
 * Errors:
 *   INVALID_DOMAIN           → 404
 *   TENANT_SUSPENDED         → 403
 *   TENANT_DISABLED          → 403
 *   TENANT_NOT_READY / FAILED → 503
 *   TENANT_DATABASE_UNAVAILABLE → 503
 *
 * Works for both production (clienta.yourcrm.com) and local dev (clienta.localhost:5000).
 */

const { resolveByDomain, normaliseHost } = require('../../infrastructure/tenant/TenantResolver');

const DOMAIN_ERROR_MAP = {
  INVALID_DOMAIN: { status: 404, message: 'Tenant not found for this domain' },
  TENANT_NOT_FOUND: { status: 404, message: 'Tenant not found' },
  TENANT_NOT_READY: { status: 503, message: 'Tenant is being provisioned, please try again later' },
  TENANT_FAILED: { status: 503, message: 'Tenant setup failed, contact support' },
  TENANT_SUSPENDED: { status: 403, message: 'Tenant account is suspended' },
  TENANT_DISABLED: { status: 403, message: 'Tenant account is disabled' },
  TENANT_DATABASE_NOT_CONFIGURED: { status: 503, message: 'Tenant database not configured' },
  TENANT_DATABASE_UNAVAILABLE: { status: 503, message: 'Tenant database is temporarily unavailable' },
  TENANT_DATABASE_MIGRATION_FAILED: { status: 503, message: 'Tenant database is in a failed migration state' },
};

async function tenantResolverMiddleware(req, res, next) {
  try {
    const rawDomainHeader = req.headers['x-tenant-domain'] || req.headers['x-tenant-slug'];
    let rawHost = rawDomainHeader || req.headers.host;

    if (!rawDomainHeader && (req.headers.origin || req.headers.referer)) {
      try {
        const originUrl = new URL(req.headers.origin || req.headers.referer);
        if (
          originUrl.hostname &&
          originUrl.hostname !== 'localhost' &&
          originUrl.hostname !== '127.0.0.1'
        ) {
          rawHost = originUrl.hostname;
        }
      } catch (e) {}
    }

    if (rawDomainHeader && !rawDomainHeader.includes('.')) {
      rawHost = `${rawDomainHeader}.localhost`;
    }

    const domain = normaliseHost(rawHost);

    if (!domain) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_HOST_HEADER', message: 'Host or X-Tenant-Domain header is required' },
      });
    }

    const tenantMeta = await resolveByDomain(domain);

    req.tenantId = tenantMeta.tenant_id;
    req.tenantMeta = tenantMeta;

    next();
  } catch (err) {
    const mapped = DOMAIN_ERROR_MAP[err.code] || { status: 500, message: 'Failed to resolve tenant' };
    return res.status(mapped.status).json({
      success: false,
      error: { code: err.code || 'TENANT_RESOLUTION_ERROR', message: mapped.message },
    });
  }
}

module.exports = { tenantResolverMiddleware };
