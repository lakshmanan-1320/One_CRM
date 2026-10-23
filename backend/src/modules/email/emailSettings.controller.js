/**
 * backend/src/modules/email/emailSettings.controller.js
 * Super Admin only (mounted after requirePanel('super_admin')).
 */

const emailSettingsService = require('./emailSettings.service');
const { ok } = require('../../common/utils/http');

const handle = (fn) => async (req, res, next) => {
  try {
    return ok(res, await fn(req));
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getEmailSettings: handle(() => emailSettingsService.getEmailSettings()),
  saveEmailSettings: handle((req) => emailSettingsService.saveEmailSettings(req.auth, req.body)),
  testConnection: handle((req) => emailSettingsService.testConnection(req.body)),
  sendTestEmail: handle((req) => emailSettingsService.sendTestEmail(req.auth, req.body)),
  getEmailStats: handle(() => emailSettingsService.getEmailStats()),
};
