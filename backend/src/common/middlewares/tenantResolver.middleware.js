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
  INVALID_TENANT_DOMAIN: { status: 404, message: 'Invalid tenant domain.' },
  INVALID_DOMAIN: { status: 404, message: 'Invalid tenant domain.' },
  TENANT_NOT_FOUND: { status: 404, message: 'Invalid tenant domain.' },
  TENANT_UNAVAILABLE: { status: 403, message: 'This workspace is currently unavailable.' },
  TENANT_NOT_READY: { status: 403, message: 'This workspace is currently unavailable.' },
  TENANT_FAILED: { status: 403, message: 'This workspace is currently unavailable.' },
  TENANT_SUSPENDED: { status: 403, message: 'This workspace is currently unavailable.' },
  TENANT_DISABLED: { status: 403, message: 'This workspace is currently unavailable.' },
  TENANT_DATABASE_NOT_CONFIGURED: { status: 403, message: 'This workspace is currently unavailable.' },
  TENANT_DATABASE_UNAVAILABLE: { status: 403, message: 'This workspace is currently unavailable.' },
  TENANT_DATABASE_MIGRATION_FAILED: { status: 403, message: 'This workspace is currently unavailable.' },
};

async function tenantResolverMiddleware(req, res, next) {
  try {
    let rawHost = req.headers['x-tenant-domain'] || req.headers.host || '';

    // In local development or proxy setups, if host header is generic localhost/127.0.0.1,
    // inspect browser Origin header URL hostname (e.g. brightpath.localhost:5173 -> brightpath.localhost)
    if (!rawHost || rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1')) {
      const origin = req.headers.origin;
      if (origin) {
        try {
          const originUrl = new URL(origin);
          if (
            originUrl.hostname &&
            originUrl.hostname !== 'localhost' &&
            originUrl.hostname !== '127.0.0.1'
          ) {
            rawHost = originUrl.hostname;
          }
        } catch (e) {}
      }
    }

    const domain = normaliseHost(rawHost);

    if (!domain) {
      return res.status(404).json({
        success: false,
        error: { code: 'INVALID_TENANT_DOMAIN', message: 'Invalid tenant domain.' },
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
