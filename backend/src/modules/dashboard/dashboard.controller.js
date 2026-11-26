const dashboardService = require('./dashboard.service');
const { ok } = require('../../common/utils/http');

async function getDashboard(req, res, next) {
  try {
    const data = await dashboardService.getDashboard(req.auth, req.permission?.scope);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboard
};
