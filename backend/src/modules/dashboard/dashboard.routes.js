const express = require('express');
const dashboardController = require('./dashboard.controller');
const { auth } = require('../../common/middlewares/auth');
const { requirePlatformNavigationPermission } = require('../../common/middlewares/permissions');

const router = express.Router();

router.get('/', auth, (req, res, next) => {
  if (req.auth?.type !== 'platform') return next();
  return requirePlatformNavigationPermission('dashboard', '', 'view')(req, res, next);
}, dashboardController.getDashboard);

module.exports = router;
