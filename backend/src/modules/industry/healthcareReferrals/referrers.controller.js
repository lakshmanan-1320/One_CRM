const referrersService = require('./referrers.service');
const { ok, created } = require('../../../common/utils/http');

async function listReferrers(req, res, next) {
  try {
    return ok(res, await referrersService.listReferrers(req.auth, req.query));
  } catch (err) { return next(err); }
}

async function getReferrer(req, res, next) {
  try {
    return ok(res, await referrersService.getReferrer(req.auth, req.params.referrerId));
  } catch (err) { return next(err); }
}

async function createReferrer(req, res, next) {
  try {
    return created(res, await referrersService.createReferrer(req.auth, req.body));
  } catch (err) { return next(err); }
}

async function updateReferrer(req, res, next) {
  try {
    return ok(res, await referrersService.updateReferrer(req.auth, req.params.referrerId, req.body));
  } catch (err) { return next(err); }
}

async function setReferrerStatus(req, res, next) {
  try {
    return ok(res, await referrersService.setReferrerStatus(req.auth, req.params.referrerId, req.body.referrerStatus));
  } catch (err) { return next(err); }
}

module.exports = {
  listReferrers,
  getReferrer,
  createReferrer,
  updateReferrer,
  setReferrerStatus,
};
