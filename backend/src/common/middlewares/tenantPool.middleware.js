/**
 * src/common/middlewares/tenantPool.middleware.js
 *
 * Middleware: Gets or creates the tenant's pg.Pool via TenantConnectionManager
 * and attaches it to req.tenantPool.
 *
 * Must run AFTER tenantResolverMiddleware (requires req.tenantId and req.tenantMeta).
 *
 * Sets on req:
 *   req.tenantPool  {pg.Pool}  - The tenant's dedicated PostgreSQL connection pool
 */

const { getTenantPool } = require('../../infrastructure/tenant/TenantConnectionManager');

async function tenantPoolMiddleware(req, res, next) {
  if (!req.tenantId || !req.tenantMeta) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'MIDDLEWARE_ORDER_ERROR',
        message: 'tenantPoolMiddleware must run after tenantResolverMiddleware',
      },
    });
  }

  try {
    req.tenantPool = getTenantPool(req.tenantId, req.tenantMeta);
    next();
  } catch (err) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'TENANT_POOL_ERROR',
        message: 'Could not establish tenant database connection: ' + err.message,
      },
    });
  }
}

module.exports = { tenantPoolMiddleware };
