/**
 * backend/src/modules/catalog/index.js
 *
 * Products & Services / Catalogue module entry point.
 *   router:         company workspace (/api/catalog)
 *   defaultsRouter: Super Admin industry defaults (/api/platform/catalog-defaults)
 */

const router = require('./catalog.routes');
const defaultsRouter = require('./catalogDefaults.routes');
const service = require('./catalog.service');
const repository = require('./catalog.repository');

module.exports = {
  router,
  defaultsRouter,
  service,
  repository,
};
