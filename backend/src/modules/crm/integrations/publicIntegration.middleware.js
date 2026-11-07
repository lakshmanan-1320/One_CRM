/**
 * backend/src/modules/crm/integrations/publicIntegration.middleware.js
 *
 * Middleware for unauthenticated public integration endpoints.
 * Responsibilities:
 *   - Server-side tenant resolution from public key (Master DB lookup, zero client spoofing)
 *   - Revocation & provider enablement checks (global & tenant overrides)
 *   - Origin verification and dynamic CORS response limited to allowed origins
 *   - Rate limiting per public key and per IP
 */

const rateLimit = require('express-rate-limit');
const masterDb = require('../../../infrastructure/masterDb');
const tenantConnectionManager = require('../../../infrastructure/tenant/TenantConnectionManager');
const providerRegistry = require('./providerRegistry');
const integrationsRepository = require('../repositories/integrations.repository');
const ApiError = require('../../../common/errors/ApiError');
const PostgresRateLimitStore = require('./utils/postgresRateLimitStore');

// Rate limiters (configurable via env, backed by distributed Postgres store or in-memory in test)
const useDistributedStore = process.env.NODE_ENV !== 'test' && process.env.RATE_LIMIT_STORE !== 'memory';

const ipRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: parseInt(process.env.PUBLIC_INTEGRATION_IP_RATE_LIMIT, 10) || 60,
  standardHeaders: true,
  legacyHeaders: false,
  store: useDistributedStore ? new PostgresRateLimitStore({ windowMs: 60 * 1000 }) : undefined,
  message: { success: false, error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests from this IP' } }
});

const keyRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: parseInt(process.env.PUBLIC_INTEGRATION_KEY_RATE_LIMIT, 10) || 120,
  keyGenerator: (req) => req.params.publicKey || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  store: useDistributedStore ? new PostgresRateLimitStore({ windowMs: 60 * 1000 }) : undefined,
  message: { success: false, error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Rate limit exceeded for this integration key' } }
});

/**
 * Server-side tenant resolver from public key.
 */
async function resolvePublicIntegration(req, res, next) {
  const publicKey = req.params.publicKey;
  if (!publicKey || typeof publicKey !== 'string') {
    return next(ApiError.badRequest('Missing public integration key', 'PUBLIC_KEY_REQUIRED'));
  }

  try {
    const sql = `
      SELECT
        ikl.public_key,
        ikl.tenant_id,
        ikl.integration_id,
        ikl.provider_code,
        ikl.revoked_at,
        t.tenant_slug,
        t.tenant_status,
        td_db.database_name,
        td_db.database_host,
        td_db.database_port,
        td_db.database_secret_reference,
        td_db.database_status
      FROM integration_key_lookup ikl
      JOIN tenants t ON t.tenant_id = ikl.tenant_id
      LEFT JOIN tenant_databases td_db ON td_db.tenant_id = t.tenant_id
      WHERE ikl.public_key = $1
      LIMIT 1
    `;

    const { rows } = await masterDb.query(sql, [publicKey]);
    if (rows.length === 0) {
      return next(ApiError.notFound('Invalid or unknown integration key', 'INTEGRATION_KEY_NOT_FOUND'));
    }

    const keyRecord = rows[0];

    // Check revocation
    if (keyRecord.revoked_at) {
      return next(ApiError.forbidden('This integration key has been revoked', 'INTEGRATION_KEY_REVOKED'));
    }

    // Check tenant active
    if (keyRecord.tenant_status && keyRecord.tenant_status.toLowerCase() !== 'active') {
      return next(ApiError.forbidden('The tenant account is currently inactive', 'TENANT_INACTIVE'));
    }

    // Check client master switch for lead integrations (rejection is indistinguishable from revoked key)
    const isMasterEnabled = await providerRegistry.isTenantIntegrationsMasterEnabled(keyRecord.tenant_id);
    if (!isMasterEnabled) {
      return next(ApiError.forbidden('This integration key has been revoked', 'INTEGRATION_KEY_REVOKED'));
    }

    // Check provider enablement (global default + tenant override)
    const isEnabled = await providerRegistry.isProviderEnabled(keyRecord.provider_code, keyRecord.tenant_id);
    if (!isEnabled) {
      return next(new ApiError(503, 'PROVIDER_DISABLED', `Provider '${keyRecord.provider_code}' is disabled for this tenant`));
    }

    // Resolve tenant database connection pool
    const tenantPool = (tenantConnectionManager.getTenantPool || tenantConnectionManager.getPool)(
      keyRecord.tenant_id,
      {
        tenant_id: keyRecord.tenant_id,
        tenant_slug: keyRecord.tenant_slug,
        database_name: keyRecord.database_name,
        database_host: keyRecord.database_host || process.env.TENANT_DB_HOST || 'localhost',
        database_port: keyRecord.database_port || process.env.TENANT_DB_PORT || 5432,
        database_secret_reference: keyRecord.database_secret_reference || 'TENANT_DB_DEFAULT_PASS',
        database_status: keyRecord.database_status
      }
    );

    // Fetch integration record from tenant DB
    const integration = await integrationsRepository.getIntegrationByPublicKey(tenantPool, publicKey);
    if (!integration) {
      return next(ApiError.notFound('Integration record not found on tenant', 'INTEGRATION_NOT_FOUND'));
    }

    if (integration.is_active === false) {
      return next(ApiError.forbidden('This integration is currently deactivated by the administrator', 'INTEGRATION_INACTIVE'));
    }

    // Attach to request
    req.tenantAuth = {
      tenantId: keyRecord.tenant_id,
      tenantPool,
      panel: 'public',
      type: 'tenant'
    };
    req.integration = integration;
    req.providerCode = keyRecord.provider_code;

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Dynamic CORS handler for Website Form endpoint.
 * Sets Access-Control headers ONLY for origins registered in integration.allowed_domains.
 */
function handleWebsiteFormCors(req, res, next) {
  const allowed = Array.isArray(req.integration?.allowed_domains) ? req.integration.allowed_domains : [];
  const reqOrigin = req.headers.origin;

  if (reqOrigin && allowed.length > 0) {
    let matches = false;
    try {
      const u = new URL(reqOrigin.startsWith('http') ? reqOrigin : `https://${reqOrigin}`);
      const host = u.hostname.toLowerCase();
      matches = allowed.some((d) => {
        const normD = d.toLowerCase().trim().replace(/^https?:\/\//, '').split('/')[0];
        return host === normD || host.endsWith(`.${normD}`);
      });
    } catch {
      matches = false;
    }

    if (matches) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Idempotency-Key');
      res.setHeader('Vary', 'Origin');
    }
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  next();
}

module.exports = {
  ipRateLimiter,
  keyRateLimiter,
  resolvePublicIntegration,
  handleWebsiteFormCors
};
