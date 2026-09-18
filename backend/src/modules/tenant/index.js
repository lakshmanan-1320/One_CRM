const router = require('./tenant.routes');
const tenantService = require('./tenant.service');
const tenantRepository = require('./tenant.repository');

module.exports = {
  router,
  tenantService,
  tenantRepository
};
