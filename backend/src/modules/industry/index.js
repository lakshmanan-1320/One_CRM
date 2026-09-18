const router = require('./industry.routes');
const industryController = require('./industry.controller');
const industryService = require('./industry.service');
const industryRepository = require('./industry.repository');

module.exports = {
  router,
  industryController,
  industryService,
  industryRepository
};
