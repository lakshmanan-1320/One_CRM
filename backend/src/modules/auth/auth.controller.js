const authService = require('./auth.service');
const { ok, created } = require('../../common/utils/http');

async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const result = await authService.refreshToken(req.body);
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function register(req, res, next) {
  try {
    const result = await authService.registerTenant(req.body);
    return created(res, result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  login,
  refresh,
  register
};
