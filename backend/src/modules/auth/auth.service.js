/**
 * src/modules/auth/auth.service.js
 *
 * Authentication service — dual context:
 *
 *   platformLogin   → Super Admin against Master DB platform_users
 *   tenantLogin     → Client Admin / Users against resolved Tenant DB
 *   refreshToken    → Verifies refresh token, issues new access + refresh pair
 */

const bcrypt = require('bcryptjs');
const authRepository = require('./auth.repository');
const { signAccess, signRefresh, verifyRefresh } = require('../../common/utils/jwt');
const ApiError = require('../../common/errors/ApiError');

/**
 * Super Admin login.
 * Authenticates platform_user against Master DB.
 * tenantPool is NOT used here.
 *
 * @param {object} params
 * @param {string} params.email
 * @param {string} params.password
 */
async function platformLogin({ email, password }) {
  const { rows, rowCount } = await authRepository.findPlatformUserByEmail(email);
  if (!rowCount) {
    throw ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  const u = rows[0];
  if (u.platform_user_status !== 'active') {
    throw ApiError.unauthorized('Account is inactive', 'ACCOUNT_INACTIVE');
  }

  const valid = await bcrypt.compare(password, u.password_hash);
  if (!valid) {
    throw ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  // Async — don't await to keep login fast
  authRepository.updatePlatformUserLastLogin(u.platform_user_id).catch(() => {});

  const tokenPayload = {
    platform_user_id: u.platform_user_id,
    type: 'platform',
    token_version: u.token_version,
  };

  return {
    accessToken: signAccess(tokenPayload),
    refreshToken: signRefresh(tokenPayload),
    panel: 'super_admin',
    user: {
      platform_user_id: u.platform_user_id,
      platform_user_name: u.platform_user_name,
      platform_user_email: u.platform_user_email,
    },
  };
}

/**
 * Tenant user login.
 * Authenticates user against the resolved Tenant DB via tenantPool.
 * Master DB is NOT touched in this path.
 *
 * @param {object} params
 * @param {string} params.email
 * @param {string} params.password
 * @param {pg.Pool} params.tenantPool    - From req.tenantPool (set by tenantPoolMiddleware)
 * @param {string} params.tenantId       - From req.tenantId  (set by tenantResolverMiddleware)
 */
async function tenantLogin({ email, password, tenantPool, tenantId }) {
  const { rows, rowCount } = await authRepository.findTenantUserByEmail(tenantPool, email);
  if (!rowCount) {
    throw ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  const u = rows[0];
  if (u.user_status !== 'active') {
    throw ApiError.unauthorized('Account is inactive or not yet activated', 'ACCOUNT_INACTIVE');
  }

  if (!u.password_hash) {
    throw ApiError.unauthorized('Password not set — use invitation link to set a password', 'PASSWORD_NOT_SET');
  }

  const valid = await bcrypt.compare(password, u.password_hash);
  if (!valid) {
    throw ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  // Async last login update — don't block response
  authRepository.updateTenantUserLastLogin(tenantPool, u.user_id).catch(() => {});

  const panel = u.is_client_admin
    ? 'client_admin'
    : Number(u.hierarchy_level) >= Number(u.deepest_role_level || u.hierarchy_level)
      ? 'employee'
      : 'manager';

  const tokenPayload = {
    user_id: u.user_id,
    tenant_id: tenantId,
    type: 'tenant',
    role: u.role_code,
    token_version: u.token_version,
  };

  return {
    accessToken: signAccess(tokenPayload),
    refreshToken: signRefresh(tokenPayload),
    tenant_id: tenantId,
    panel,
    user: {
      user_id: u.user_id,
      user_name: u.user_name,
      email: u.email,
      role: { role_id: u.role_id, role_code: u.role_code, role_name: u.role_name },
    },
  };
}

/**
 * Refresh token — issues a new access + refresh token pair.
 * Validates token_type: 'refresh'.
 *
 * @param {string} token - The refresh token from the client
 */
async function refreshToken(token) {
  let payload;
  try {
    payload = verifyRefresh(token || '');
  } catch {
    throw ApiError.unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
  }

  if (payload.token_type !== 'refresh') {
    throw ApiError.unauthorized('Not a refresh token', 'INVALID_REFRESH_TOKEN');
  }

  // Re-issue new tokens with same identity (token_version preserved)
  const clean = payload.type === 'platform'
    ? { platform_user_id: payload.platform_user_id, type: 'platform', token_version: payload.token_version }
    : { user_id: payload.user_id, tenant_id: payload.tenant_id, type: 'tenant', role: payload.role, token_version: payload.token_version };

  return {
    accessToken: signAccess(clean),
    refreshToken: signRefresh(clean),
  };
}

async function changePassword(auth, { currentPassword, newPassword }) {
  const isPlatform = auth.type === 'platform';
  const userId = isPlatform ? auth.platformUserId : auth.userId;
  const current = isPlatform
    ? await authRepository.findPlatformPassword(userId)
    : await authRepository.findTenantPassword(auth.tenantPool, userId);
  if (!current.rowCount || !current.rows[0].password_hash) {
    throw ApiError.notFound('User account not found', 'USER_NOT_FOUND');
  }
  if (!(await bcrypt.compare(currentPassword, current.rows[0].password_hash))) {
    throw ApiError.unauthorized('Current password is incorrect', 'CURRENT_PASSWORD_INCORRECT');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  const result = isPlatform
    ? await authRepository.changePlatformPassword(userId, passwordHash, current.rows[0].token_version)
    : await authRepository.changeTenantPassword(auth.tenantPool, userId, passwordHash, current.rows[0].token_version);
  if (!result.rowCount) {
    throw ApiError.conflict('Password was changed in another session. Please sign in again.', 'PASSWORD_CHANGE_CONFLICT');
  }
  return { message: 'Password changed successfully. Please sign in again.' };
}

module.exports = { platformLogin, tenantLogin, refreshToken, changePassword };
