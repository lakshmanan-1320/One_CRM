/**
 * src/common/utils/jwt.js
 *
 * JWT utility — uses explicit user_id / platform_user_id claims (not generic "sub")
 * for readability and consistency with entity-specific PK naming.
 *
 * Access token payload (platform):
 *   { platform_user_id, type: 'platform', token_version }
 *
 * Access token payload (tenant):
 *   { user_id, tenant_id, type: 'tenant', role, token_version }
 *
 * Refresh token: same + { token_type: 'refresh' }
 */

const jwt = require('jsonwebtoken');

const JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || process.env.REFRESH_TOKEN_EXPIRES_IN || '7d';

if (!JWT_ACCESS_SECRET) {
  throw new Error('[jwt] JWT_ACCESS_SECRET is not set in .env');
}

/**
 * Signs an access token.
 * @param {object} payload - Must contain either platform_user_id (platform) or user_id + tenant_id (tenant)
 * @returns {string} Signed JWT
 */
function signAccess(payload) {
  return jwt.sign(payload, JWT_ACCESS_SECRET, { expiresIn: JWT_ACCESS_EXPIRES_IN });
}

/**
 * Signs a refresh token.
 * @param {object} payload
 * @returns {string} Signed JWT with token_type: 'refresh'
 */
function signRefresh(payload) {
  return jwt.sign(
    { ...payload, token_type: 'refresh' },
    JWT_REFRESH_SECRET,
    { expiresIn: JWT_REFRESH_EXPIRES_IN }
  );
}

/**
 * Verifies an access token.
 * @param {string} token
 * @returns {object} Decoded payload
 * @throws {JsonWebTokenError | TokenExpiredError}
 */
function verifyAccess(token) {
  return jwt.verify(token, JWT_ACCESS_SECRET);
}

/**
 * Verifies a refresh token.
 * @param {string} token
 * @returns {object} Decoded payload
 */
function verifyRefresh(token) {
  return jwt.verify(token, JWT_REFRESH_SECRET);
}

// Backward-compatible alias (used by existing modules still on the old shape)
function verify(token) {
  return verifyAccess(token);
}

module.exports = { signAccess, signRefresh, verifyAccess, verifyRefresh, verify };
