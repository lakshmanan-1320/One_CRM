/**
 * backend/src/modules/catalog/catalogDefaults.controller.js
 *
 * Super Admin: industry catalogue defaults.
 */

const defaultsService = require('./catalogDefaults.service');
const { ok, created } = require('../../common/utils/http');

async function getOverview(req, res, next) {
  try {
    return ok(res, await defaultsService.getOverview());
  } catch (err) {
    next(err);
  }
}

async function createTemplate(req, res, next) {
  try {
    return created(res, await defaultsService.createTemplate(req.body));
  } catch (err) {
    next(err);
  }
}

async function updateTemplate(req, res, next) {
  try {
    return ok(res, await defaultsService.updateTemplate(req.params.industryKey, req.body));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getOverview,
  createTemplate,
  updateTemplate,
};
