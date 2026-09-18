const router = require('./dashboard.routes');
const dashboardService = require('./dashboard.service');
const dashboardRepository = require('./dashboard.repository');

module.exports = {
  router,
  dashboardService,
  dashboardRepository
};
