const tenantService = require('./tenant.service');
const { ok } = require('../../common/utils/http');

const handle = (fn) => async (req, res, next) => {
  try {
    return ok(res, await fn(req));
  } catch (err) {
    next(err);
  }
};

const getCompanyProfile = handle((req) => tenantService.getCompanyProfile(req.auth));
const updateCompanyProfile = handle((req) => tenantService.updateCompanyProfile(req.auth, req.body));
const uploadCompanyLogo = handle((req) => tenantService.uploadCompanyLogo(req.auth, req.body));
const removeCompanyLogo = handle((req) => tenantService.removeCompanyLogo(req.auth));
const getMyProfile = handle((req) => tenantService.getMyProfile(req.auth));
const updateMyProfile = handle((req) => tenantService.updateMyProfile(req.auth, req.body));
const getFeatures = handle((req) => tenantService.getFeatures(req.auth));

module.exports = {
  getCompanyProfile,
  updateCompanyProfile,
  uploadCompanyLogo,
  removeCompanyLogo,
  getMyProfile,
  updateMyProfile,
  getFeatures,
};
