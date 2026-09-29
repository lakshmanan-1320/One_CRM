const router = require('./reports.routes');
const reportsService = require('./reports.service');
const reportsRepository = require('./reports.repository');

module.exports = {
  router,
  reportsService,
  reportsRepository,
};