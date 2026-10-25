const express = require('express');
const tenantController = require('./tenant.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { tenantResolverMiddleware } = require('../../common/middlewares/tenantResolver.middleware');
const { tenantPoolMiddleware } = require('../../common/middlewares/tenantPool.middleware');
const { updateProfileSchema, validate } = require('./tenant.validation');
const tenantSettingsController = require('./tenantSettings.controller');
const integrationRoutes = require('./integration.routes');
const router = express.Router();

router.use(
  tenantResolverMiddleware,
  tenantPoolMiddleware,
  auth
);

router.get('/profile', requirePanel('client_admin'), tenantController.getProfile);
router.patch('/profile', requirePanel('client_admin'), validate(updateProfileSchema), tenantController.updateProfile);
router.get('/features', tenantController.getFeatures);
router.use('/integrations', integrationRoutes);
router.get('/settings', tenantSettingsController.getSettings);
router.get('/settings/:key', tenantSettingsController.getSetting);
router.put('/settings/:key', tenantSettingsController.updateSetting);

module.exports = router;
