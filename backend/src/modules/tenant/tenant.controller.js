const tenantService = require('./tenant.service');
const { ok } = require('../../common/utils/http');

async function getProfile(req, res, next) {
  try {
    const data = await tenantService.getProfile(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const data = await tenantService.updateProfile(req.auth, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getFeatures(req, res, next) {
  try {
    const data = await tenantService.getFeatures(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  getFeatures
};
