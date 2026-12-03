const eyeCampsService = require('./eyeCamps.service');
const { ok, created } = require('../../../common/utils/http');

async function getEyeCampFormOptions(req, res, next) {
  try {
    return ok(res, await eyeCampsService.getEyeCampFormOptions(req.auth));
  } catch (err) { return next(err); }
}

async function listEyeCamps(req, res, next) {
  try {
    return ok(res, await eyeCampsService.listEyeCamps(req.auth, req.query));
  } catch (err) { return next(err); }
}

async function getEyeCamp(req, res, next) {
  try {
    return ok(res, await eyeCampsService.getEyeCamp(req.auth, req.params.eyeCampId));
  } catch (err) { return next(err); }
}

async function createEyeCamp(req, res, next) {
  try {
    return created(res, await eyeCampsService.createEyeCamp(req.auth, req.body));
  } catch (err) { return next(err); }
}

async function updateEyeCamp(req, res, next) {
  try {
    return ok(res, await eyeCampsService.updateEyeCamp(req.auth, req.params.eyeCampId, req.body));
  } catch (err) { return next(err); }
}

async function changeEyeCampStatus(req, res, next) {
  try {
    return ok(res, await eyeCampsService.changeEyeCampStatus(req.auth, req.params.eyeCampId, req.body));
  } catch (err) { return next(err); }
}

async function replaceEyeCampStaff(req, res, next) {
  try {
    return ok(res, await eyeCampsService.replaceEyeCampStaff(req.auth, req.params.eyeCampId, req.body.staff));
  } catch (err) { return next(err); }
}

async function listCampRegistrations(req, res, next) {
  try {
    return ok(res, await eyeCampsService.listCampRegistrations(req.auth, req.params.eyeCampId, req.query));
  } catch (err) { return next(err); }
}

async function addCampRegistration(req, res, next) {
  try {
    return created(res, await eyeCampsService.addCampRegistration(req.auth, req.params.eyeCampId, req.body));
  } catch (err) { return next(err); }
}

async function updateCampRegistration(req, res, next) {
  try {
    return ok(res, await eyeCampsService.updateCampRegistration(
      req.auth, req.params.eyeCampId, req.params.campRegistrationId, req.body
    ));
  } catch (err) { return next(err); }
}

async function importCampRegistrations(req, res, next) {
  try {
    return ok(res, await eyeCampsService.importCampRegistrations(req.auth, req.params.eyeCampId, req.body.registrations));
  } catch (err) { return next(err); }
}

module.exports = {
  getEyeCampFormOptions,
  listEyeCamps,
  getEyeCamp,
  createEyeCamp,
  updateEyeCamp,
  changeEyeCampStatus,
  replaceEyeCampStaff,
  listCampRegistrations,
  addCampRegistration,
  updateCampRegistration,
  importCampRegistrations,
};
