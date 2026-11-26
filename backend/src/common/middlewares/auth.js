/**
 * src/common/middlewares/auth.js
 *
 * Authentication middleware â€” supports dual context:
 *
 *   type === 'platform'  â†’ Super Admin
 *     - Verifies JWT platform_user_id against Master DB platform_users
 *     - Sets req.auth.type = 'platform'
 *
 *   type === 'tenant'    â†’ Client Admin / Manager / Employee
 *     - Requires req.tenantPool (set by tenantPoolMiddleware before auth)
 *     - Verifies JWT user_id against tenant DB users
 *     - Validates token_version to support revocation
 *     - Sets req.auth.type = 'tenant'
 *
 * The Master DB is NEVER queried for tenant user authentication.
 * Tenant status check uses req.tenantMeta (already resolved by tenantResolverMiddleware).
 */

const { verifyAccess } = require('../utils/jwt');
const masterDb = require('../../infrastructure/masterDb');
const ApiError = require('../errors/ApiError');
const { resolveById, resolveByDomain, normaliseHost } = require('../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../infrastructure/tenant/TenantConnectionManager');

async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    let token = null;

    if (header.startsWith('Bearer ')) {
      token = header.slice(7);
    } else if (req.query && req.query.token) {
      token = req.query.token;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: { code: 'AUTH_REQUIRED', message: 'Bearer token required' },
      });
    }

    let payload;
    try {
      payload = verifyAccess(token);
    } catch (e) {
      const expired = e.name === 'TokenExpiredError';
      return res.status(401).json({
        success: false,
        error: {
          code: expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
          message: expired ? 'Access token expired' : 'Access token signature is invalid',
        },
      });
    }

    // â”€â”€ Platform (Super Admin) authentication â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if (payload.type === 'platform') {
      if (!payload.platform_user_id) {
        return res.status(401).json({
          success: false,
          error: { code: 'INVALID_TOKEN', message: 'Malformed platform token' },
        });
      }

      const { rows, rowCount } = await masterDb.query(
        `SELECT u.platform_user_id, u.platform_user_name, u.platform_user_email,
                u.platform_user_status, u.token_version, u.role,
                r.role_name,
                COALESCE(r.hierarchy_level, 0) AS hierarchy_level,
                COALESCE(r.is_supervisory, false) AS is_supervisory
         FROM platform_users u
         LEFT JOIN platform_roles r ON r.role_code = u.role
         WHERE u.platform_user_id = $1`,
        [payload.platform_user_id]
      );

      if (!rowCount || rows[0].platform_user_status !== 'active') {
        return res.status(401).json({
          success: false,
          error: { code: 'ACCOUNT_INACTIVE', message: 'Account is inactive' },
        });
      }

      // Token version check â€” protects against revoked tokens after password change
      if (rows[0].token_version !== payload.token_version) {
        return res.status(401).json({
          success: false,
          error: { code: 'TOKEN_REVOKED', message: 'Token has been revoked' },
        });
      }

      req.auth = {
        type: 'platform',
        panel: rows[0].role === 'super_admin' ? 'super_admin' : 'platform_user',
        platformUserId: rows[0].platform_user_id,
        tenantId: null,
        user: rows[0],
      };

      return next();
    }

    // â”€â”€ Tenant (Client Admin / Manager / Employee) authentication â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if (payload.type === 'tenant') {
      if (!payload.user_id || !payload.tenant_id) {
        return res.status(401).json({
          success: false,
          error: { code: 'INVALID_TOKEN', message: 'Malformed tenant token' },
        });
      }

      // If req.tenantPool is not already set by upstream middleware,
      // resolve tenant strictly from the current request domain, NOT from JWT tenant_id alone!
      if (!req.tenantPool) {
        let rawHost = req.headers['x-tenant-domain'] || req.headers.host || '';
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

        let tenantMeta;
        try {
          tenantMeta = await resolveByDomain(domain);
        } catch (domainErr) {
          return res.status(domainErr.code === 'INVALID_TENANT_DOMAIN' ? 404 : 403).json({
            success: false,
            error: {
              code: domainErr.code || 'INVALID_TENANT_DOMAIN',
              message: domainErr.message || 'Invalid tenant domain.',
            },
          });
        }

        req.tenantId = tenantMeta.tenant_id;
        req.tenantMeta = tenantMeta;
        req.tenantPool = getTenantPool(tenantMeta.tenant_id, tenantMeta);
      }

      // Validate JWT tenant_id matches the request domain's resolved tenant (prevents cross-tenant JWT reuse)
      if (req.tenantId && req.tenantId !== payload.tenant_id) {
        return res.status(401).json({
          success: false,
          error: { code: 'TENANT_MISMATCH', message: 'Token does not match this workspace domain.' },
        });
      }

      // Query user from Tenant DB â€” no Master DB touch
      const { rows, rowCount } = await req.tenantPool.query(
        `SELECT u.user_id, u.role_id, u.user_name, u.email, u.user_status,
                u.token_version, u.two_factor_enabled, u.last_login_at,
                r.role_name, r.role_code, r.hierarchy_level, r.is_client_admin,
                (SELECT MAX(worker_role.hierarchy_level)
                   FROM roles worker_role
                  WHERE worker_role.hierarchy_level > 1
                    AND NOT worker_role.is_client_admin) AS deepest_role_level
         FROM users u
         JOIN roles r ON r.role_id = u.role_id
         WHERE u.user_id = $1`,
        [payload.user_id]
      );

      if (!rowCount || rows[0].user_status !== 'active') {
        return res.status(401).json({
          success: false,
          error: { code: 'ACCOUNT_INACTIVE', message: 'Account is inactive' },
        });
      }

      // Token version check
      if (rows[0].token_version !== payload.token_version) {
        return res.status(401).json({
          success: false,
          error: { code: 'TOKEN_REVOKED', message: 'Token has been revoked' },
        });
      }

      const u = rows[0];
      const panel = u.is_client_admin
        ? 'client_admin'
        : Number(u.hierarchy_level) >= Number(u.deepest_role_level || u.hierarchy_level)
          ? 'employee'
          : 'manager';

      req.auth = {
        type: 'tenant',
        panel,
        userId: u.user_id,
        tenantId: payload.tenant_id,
        tenantPool: req.tenantPool,
        tenantMeta: req.tenantMeta,
        roleId: u.role_id,
        roleCode: u.role_code,
        roleName: u.role_name,
        hierarchyLevel: u.hierarchy_level,
        user: u,
      };

      return next();
    }

    // Unknown token type
    return res.status(401).json({
      success: false,
      error: { code: 'INVALID_TOKEN', message: 'Unknown token type' },
    });
  } catch (e) {
    console.error('[auth middleware] Unexpected error:', e.message);
    return res.status(500).json({
      success: false,
      error: { code: 'AUTH_CHECK_FAILED', message: 'Authentication could not be verified. Check the backend log.' },
    });
  }
}

/**
 * Panel guard â€” restricts route to specific panel roles.
 * @param {...string} panels - e.g. 'super_admin', 'client_admin', 'manager', 'employee'
 */
function requirePanel(...panels) {
  return (req, res, next) => {
    if (panels.includes(req.auth?.panel)) return next();
    return res.status(403).json({
      success: false,
      error: { code: 'PANEL_FORBIDDEN', message: "You don't have access to this action." },
    });
  };
}

module.exports = { auth, requirePanel };
