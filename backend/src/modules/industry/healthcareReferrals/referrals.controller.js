const referralsService = require('./referrals.service');
const { REFERRAL_VISIBILITY_COLUMN } = require('./referrals.repository');
const { visibleOwnerSql } = require('../../../common/middlewares/permissions');
const { ok, created } = require('../../../common/utils/http');

// Own / team / all scope from the user's Referrals menu permission.
function referralVisibility(req) {
  return visibleOwnerSql(req, REFERRAL_VISIBILITY_COLUMN, [], 1);
}

async function getReferralFormOptions(req, res, next) {
  try {
    return ok(res, await referralsService.getReferralFormOptions(req.auth));
  } catch (err) { return next(err); }
}

async function listReferrals(req, res, next) {
  try {
    return ok(res, await referralsService.listReferrals(req.auth, req.query, referralVisibility(req)));
  } catch (err) { return next(err); }
}

async function getReferral(req, res, next) {
  try {
    return ok(res, await referralsService.getReferral(req.auth, req.params.referralId, referralVisibility(req)));
  } catch (err) { return next(err); }
}

async function createReferral(req, res, next) {
  try {
    return created(res, await referralsService.createReferral(req.auth, req.body));
  } catch (err) { return next(err); }
}

async function updateReferral(req, res, next) {
  try {
    return ok(res, await referralsService.updateReferral(req.auth, req.params.referralId, req.body, referralVisibility(req)));
  } catch (err) { return next(err); }
}

async function changeReferralStatus(req, res, next) {
  try {
    return ok(res, await referralsService.changeReferralStatus(req.auth, req.params.referralId, req.body, referralVisibility(req)));
  } catch (err) { return next(err); }
}

async function linkReferralPatient(req, res, next) {
  try {
    return ok(res, await referralsService.linkReferralPatient(
      req.auth, req.params.referralId, req.body.patientId, referralVisibility(req)
    ));
  } catch (err) { return next(err); }
}

async function scheduleReferralFollowUp(req, res, next) {
  try {
    return created(res, await referralsService.scheduleReferralFollowUp(
      req.auth, req.params.referralId, req.body, referralVisibility(req)
    ));
  } catch (err) { return next(err); }
}

async function setReferralOutcomeShared(req, res, next) {
  try {
    return ok(res, await referralsService.setReferralOutcomeShared(
      req.auth, req.params.referralId, req.body.outcomeShared, referralVisibility(req)
    ));
  } catch (err) { return next(err); }
}

async function setReferralActive(req, res, next) {
  try {
    return ok(res, await referralsService.setReferralActive(
      req.auth, req.params.referralId, req.body.isActive, referralVisibility(req)
    ));
  } catch (err) { return next(err); }
}

module.exports = {
  getReferralFormOptions,
  listReferrals,
  getReferral,
  createReferral,
  updateReferral,
  changeReferralStatus,
  linkReferralPatient,
  scheduleReferralFollowUp,
  setReferralOutcomeShared,
  setReferralActive,
};
