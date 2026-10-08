const express = require('express');
const reportsController = require('./reports.controller');
const { auth } = require('../../common/middlewares/auth');
const {
  tenantResolverMiddleware,
} = require('../../common/middlewares/tenantResolver.middleware');
const {
  tenantPoolMiddleware,
} = require('../../common/middlewares/tenantPool.middleware');
const { requirePermission } = require('../../common/middlewares/permissions');
const { requireFeature } = require('../../common/middlewares/feature.middleware');

const router = express.Router();

router.use(
  tenantResolverMiddleware,
  tenantPoolMiddleware,
  auth
);

router.get(
  '/',
  requireFeature('sales_reports'),
  requirePermission('reports.view'),
  reportsController.getReports
);

module.exports = router;