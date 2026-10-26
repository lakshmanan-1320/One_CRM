/**
 * backend/src/realtime/socket.auth.js
 *
 * Socket.IO handshake authentication middleware.
 * Verifies JWT tokens from client connection handshakes.
 * Binds authenticated user context onto the socket:
 *   - platform_user: { type: 'platform_user', platformUserId, role, name, email }
 *   - tenant_user:   { type: 'tenant_user', userId, tenantId, name, email }
 */

const { verifyAccess } = require('../common/utils/jwt');
const masterDb = require('../infrastructure/masterDb');
const { resolveById } = require('../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../infrastructure/tenant/TenantConnectionManager');

async function socketAuthMiddleware(socket, next) {
  try {
    const authHeader = socket.handshake.auth?.token || socket.handshake.headers?.authorization || '';
    let token = null;

    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (authHeader) {
      token = authHeader.trim();
    } else if (socket.handshake.query?.token) {
      token = socket.handshake.query.token;
    }

    if (!token) {
      return next(new Error('AUTH_REQUIRED'));
    }

    let payload;
    try {
      payload = verifyAccess(token);
    } catch (err) {
      return next(new Error('INVALID_TOKEN'));
    }

    // 1. Platform User (Super Admin / Support Agent)
    if (payload.type === 'platform') {
      if (!payload.platform_user_id) {
        return next(new Error('MALFORMED_PLATFORM_TOKEN'));
      }

      const { rows, rowCount } = await masterDb.query(
        `SELECT u.platform_user_id, u.platform_user_name, u.platform_user_email,
                u.platform_user_status, u.token_version, u.role,
                COALESCE(r.is_supervisory, false) AS is_supervisory
         FROM platform_users u
         LEFT JOIN platform_roles r ON r.role_code = u.role
         WHERE u.platform_user_id = $1`,
        [payload.platform_user_id]
      );

      if (!rowCount || rows[0].platform_user_status !== 'active') {
        return next(new Error('ACCOUNT_INACTIVE'));
      }

      if (rows[0].token_version !== payload.token_version) {
        return next(new Error('TOKEN_REVOKED'));
      }

      socket.user = {
        type: 'platform_user',
        platformUserId: rows[0].platform_user_id,
        role: rows[0].role,
        is_supervisory: rows[0].is_supervisory === true,
        name: rows[0].platform_user_name,
        email: rows[0].platform_user_email,
      };

      return next();
    }

    // 2. Tenant User (Client Admin / Client Requester)
    if (payload.type === 'tenant') {
      if (!payload.user_id || !payload.tenant_id) {
        return next(new Error('MALFORMED_TENANT_TOKEN'));
      }

      const tenantMeta = await resolveById(payload.tenant_id);
      if (!tenantMeta || String(tenantMeta.tenant_status).toLowerCase() !== 'active') {
        return next(new Error('TENANT_INACTIVE'));
      }

      const tenantPool = getTenantPool(tenantMeta.tenant_id, tenantMeta);
      const { rows, rowCount } = await tenantPool.query(
        `SELECT u.user_id, u.user_name, u.email, u.user_status, u.token_version,
                r.role_code, r.is_client_admin
         FROM users u
         JOIN roles r ON r.role_id = u.role_id
         WHERE u.user_id = $1`,
        [payload.user_id]
      );

      if (!rowCount || rows[0].user_status !== 'active') {
        return next(new Error('ACCOUNT_INACTIVE'));
      }

      if (rows[0].token_version !== payload.token_version) {
        return next(new Error('TOKEN_REVOKED'));
      }

      socket.user = {
        type: 'tenant_user',
        userId: rows[0].user_id,
        tenantId: payload.tenant_id,
        name: rows[0].user_name,
        email: rows[0].email,
        isClientAdmin: rows[0].is_client_admin,
      };

      return next();
    }

    return next(new Error('UNKNOWN_TOKEN_TYPE'));
  } catch (err) {
    console.error('[socket.auth] Authentication error:', err.message);
    return next(new Error('AUTHENTICATION_FAILED'));
  }
}

module.exports = {
  socketAuthMiddleware,
};
