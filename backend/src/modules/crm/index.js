const router = require('./crm.routes');
const crmController = require('./crm.controller');
const crmService = require('./crm.service');
const crmRepository = require('./repositories');

module.exports = {
  router,
  crmController,
  crmService,
  crmRepository
};
