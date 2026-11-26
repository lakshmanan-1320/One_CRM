const express = require('express');
const dashboardController = require('./dashboard.controller');
const { auth } = require('../../common/middlewares/auth');
const { requirePlatformNavigationPermission, requireTenantNavigationPermission } = require('../../common/middlewares/permissions');

const router = express.Router();
// Dashboard is represented by the tenant catalog's Overview and Analytics
// submenus. A custom role can be granted either entry without a top-level row.
const tenantDashboardAccess = requireTenantNavigationPermission([
  { menuKey: 'dashboard', submenuKey: 'overview' },
  { menuKey: 'dashboard', submenuKey: 'analytics' },
], 'view');

router.get('/', auth, (req, res, next) => {
  if (req.auth?.type === 'platform') return requirePlatformNavigationPermission('dashboard', '', 'view')(req, res, next);
  return tenantDashboardAccess(req, res, next);
}, dashboardController.getDashboard);

module.exports = router;
