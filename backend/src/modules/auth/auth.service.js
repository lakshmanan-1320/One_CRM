const bcrypt = require('bcryptjs');
const authRepository = require('./auth.repository');
const { signAccess, signRefresh, verify } = require('../../common/utils/jwt');
const { withTransaction } = require('../../../config/db');
const ApiError = require('../../common/errors/ApiError');

async function login({ email, password }) {
  const p = await authRepository.findPlatformUserByEmail(email);
  if (p.rowCount) {
    const platformUser = p.rows[0];
    if (platformUser.status !== 'active' || !(await bcrypt.compare(password, platformUser.password_hash))) {
      throw ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
    }
    const a = { sub: platformUser.id, type: 'platform' };
    return {
      accessToken: signAccess(a),
      refreshToken: signRefresh(a),
      panel: 'super_admin',
      user: { id: platformUser.id, name: platformUser.name, email: platformUser.email }
    };
  }

  const r = await authRepository.findTenantUserByEmail(email);
  if (!r.rowCount) {
    throw ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  const u = r.rows[0];
  if (u.status !== 'active' || u.tenant_status !== 'active' || !(await bcrypt.compare(password, u.password_hash || ''))) {
    throw ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  const panel = u.is_client_admin ? 'client_admin' : (u.role_code === 'employee' ? 'employee' : 'manager');
  await authRepository.updateLastLogin(u.tenant_id, u.id);

  const a = { sub: u.id, type: 'tenant', tenantId: u.tenant_id, roleId: u.role_id };
  return {
    accessToken: signAccess(a),
    refreshToken: signRefresh(a),
    panel,
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      role: { id: u.role_id, code: u.role_code, name: u.role_name }
    },
    tenant: { id: u.tenant_id, name: u.tenant_name, slug: u.tenant_slug }
  };
}

async function refreshToken({ refreshToken: token }) {
  const payload = verify(token || '');
  if (payload.tokenType !== 'refresh') {
    throw ApiError.unauthorized('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
  }
  const clean = {
    sub: payload.sub,
    type: payload.type,
    tenantId: payload.tenantId,
    roleId: payload.roleId
  };
  return {
    accessToken: signAccess(clean),
    refreshToken: signRefresh(clean)
  };
}

async function registerTenant(data) {
  try {
    return await withTransaction(null, async (client) => {
      const plan = await authRepository.findActivePlanByCode(data.planCode, { client });
      if (!plan.rowCount) {
        throw ApiError.badRequest('Plan not found', 'PLAN_NOT_FOUND');
      }

      const hash = await bcrypt.hash(data.password, 12);

      const t = await authRepository.createTenant({
        companyName: data.companyName,
        slug: data.slug,
        industryType: data.industryType
      }, { client });
      const tenant = t.rows[0];

      const role = await authRepository.createRole({
        tenantId: tenant.id,
        name: 'Client Admin',
        code: 'client_admin',
        hierarchyLevel: 0,
        isSystem: true,
        isClientAdmin: true
      }, { client });
      const adminRoleId = role.rows[0].id;

      const u = await authRepository.createUser({
        tenantId: tenant.id,
        roleId: adminRoleId,
        name: data.adminName,
        email: data.email,
        passwordHash: hash
      }, { client });
      const adminUser = u.rows[0];

      await authRepository.createSubscription({
        tenantId: tenant.id,
        planId: plan.rows[0].id
      }, { client });

      await authRepository.createTenantFeature({
        tenantId: tenant.id,
        featureCode: 'core',
        enabled: true
      }, { client });

      const permRows = await authRepository.getSystemPermissions({ client });

      for (const roleSpec of [
        { name: 'Manager', code: 'manager', level: 1 },
        { name: 'Employee', code: 'employee', level: 0 }
      ]) {
        const rr = await authRepository.createRole({
          tenantId: tenant.id,
          name: roleSpec.name,
          code: roleSpec.code,
          hierarchyLevel: roleSpec.level,
          isSystem: true,
          isClientAdmin: false
        }, { client });

        for (const p of permRows.rows) {
          await authRepository.assignRolePermission({
            roleId: rr.rows[0].id,
            permissionId: p.id,
            scope: roleSpec.code === 'manager' ? 'team' : 'own'
          }, { client });
        }
      }

      for (const p of permRows.rows) {
        await authRepository.assignRolePermission({
          roleId: adminRoleId,
          permissionId: p.id,
          scope: 'all'
        }, { client });
      }

      const a = { sub: adminUser.id, type: 'tenant', tenantId: tenant.id, roleId: adminRoleId };
      return {
        accessToken: signAccess(a),
        refreshToken: signRefresh(a),
        panel: 'client_admin',
        tenant,
        user: adminUser
      };
    });
  } catch (err) {
    if (err.code === '23505') {
      throw ApiError.conflict('Company slug or email already exists', 'DUPLICATE_ENTRY');
    }
    throw err;
  }
}

module.exports = {
  login,
  refreshToken,
  registerTenant
};
