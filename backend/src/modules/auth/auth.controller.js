/**
 * src/modules/auth/auth.controller.js
 *
 * Auth controller — routes requests to the correct service method:
 *
 *   POST /api/auth/platform/login  → Super Admin login (Master DB)
 *   POST /api/auth/login           → Tenant user login (Tenant DB via tenantPool)
 *   POST /api/auth/refresh         → Refresh token
 *   POST /api/auth/register        → Provision new tenant (delegates to provisioning service)
 */

const authService = require('./auth.service');
const { ok } = require('../../common/utils/http');

async function platformLogin(req, res, next) {
  try {
    const result = await authService.platformLogin(req.body);
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function tenantLogin(req, res, next) {
  try {
    // tenantPool and tenantId are set by tenantResolverMiddleware + tenantPoolMiddleware
    const result = await authService.tenantLogin({
      ...req.body,
      tenantPool: req.tenantPool,
      tenantId: req.tenantId,
    });
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const result = await authService.refreshToken(req.body.refreshToken);
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const result = await authService.changePassword(req.auth, req.body);
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

module.exports = { platformLogin, tenantLogin, refresh, changePassword };
