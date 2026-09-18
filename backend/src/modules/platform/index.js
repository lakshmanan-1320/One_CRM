const router = require('./platform.routes');
const platformService = require('./platform.service');
const platformRepository = require('./platform.repository');

module.exports = {
  router,
  platformService,
  platformRepository
};
