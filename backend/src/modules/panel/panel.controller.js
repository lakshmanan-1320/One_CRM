const panelService = require('./panel.service');
const { ok } = require('../../common/utils/http');

async function getMe(req, res, next) {
  try {
    const data = await panelService.getMe(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getPermissions(req, res, next) {
  try {
    const data = await panelService.getPermissions(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMe,
  getPermissions
};
