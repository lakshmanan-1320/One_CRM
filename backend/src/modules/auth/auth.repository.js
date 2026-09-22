/**
 * src/modules/auth/auth.repository.js
 *
 * Repository for authentication queries.
 * Queries use entity-specific PK names (platform_user_id, user_id, role_id, etc.)
 *
 * Platform queries → masterDb
 * Tenant queries   → tenantPool (passed in, from req.tenantPool)
 */

const masterDb = require('../../infrastructure/masterDb');

// ── Platform User (Master DB) ─────────────────────────────────────────────────

async function findPlatformUserByEmail(email) {
  return masterDb.query(
    `SELECT platform_user_id, platform_user_name, platform_user_email,
            password_hash, platform_user_status, token_version
     FROM platform_users
     WHERE LOWER(platform_user_email) = LOWER($1)`,
    [email]
  );
}

async function updatePlatformUserLastLogin(platformUserId) {
  return masterDb.query(
    `UPDATE platform_users SET last_login_at = NOW(), updated_at = NOW()
     WHERE platform_user_id = $1`,
    [platformUserId]
  );
}

// ── Tenant User (Tenant DB — pool passed in) ──────────────────────────────────

async function findTenantUserByEmail(tenantPool, email) {
  return tenantPool.query(
    `SELECT u.user_id, u.role_id, u.user_name, u.email, u.password_hash,
            u.user_status, u.token_version, u.two_factor_enabled, u.last_login_at,
            r.role_name, r.role_code, r.hierarchy_level, r.is_client_admin
     FROM users u
     JOIN roles r ON r.role_id = u.role_id
     WHERE LOWER(u.email) = LOWER($1)
     LIMIT 1`,
    [email]
  );
}

async function updateTenantUserLastLogin(tenantPool, userId) {
  return tenantPool.query(
    `UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE user_id = $1`,
    [userId]
  );
}

module.exports = {
  findPlatformUserByEmail,
  updatePlatformUserLastLogin,
  findTenantUserByEmail,
  updateTenantUserLastLogin,
};
