const express = require('express');
const tenantController = require('./tenant.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { tenantResolverMiddleware } = require('../../common/middlewares/tenantResolver.middleware');
const { tenantPoolMiddleware } = require('../../common/middlewares/tenantPool.middleware');
const {
  COMPANY_EDITABLE_FIELDS,
  MY_PROFILE_EDITABLE_FIELDS,
  updateCompanyProfileSchema,
  updateMyProfileSchema,
  logoUploadSchema,
  onlyFields,
  validate,
} = require('./tenant.validation');
const tenantSettingsController = require('./tenantSettings.controller');
const integrationRoutes = require('./integration.routes');
const router = express.Router();

router.use(
  tenantResolverMiddleware,
  tenantPoolMiddleware,
  auth
);

// ── Company Profile ─────────────────────────────────────────────────────────
// Every client user can view it; only the Client Admin can change the fields
// the Super Admin allows. Order matters: role check -> reject non-editable
// fields (before validation could silently strip them) -> validate formats.
router.get('/company-profile', tenantController.getCompanyProfile);
router.patch(
  '/company-profile',
  requirePanel('client_admin'),
  onlyFields(COMPANY_EDITABLE_FIELDS, 'These company details are managed by your provider.'),
  validate(updateCompanyProfileSchema),
  tenantController.updateCompanyProfile
);
router.put('/company-profile/logo', requirePanel('client_admin'), validate(logoUploadSchema), tenantController.uploadCompanyLogo);
router.delete('/company-profile/logo', requirePanel('client_admin'), tenantController.removeCompanyLogo);

// ── My Profile (own account; any client user) ───────────────────────────────
router.get('/me', tenantController.getMyProfile);
router.patch(
  '/me',
  onlyFields(MY_PROFILE_EDITABLE_FIELDS, 'Only your name and mobile number can be changed here.'),
  validate(updateMyProfileSchema),
  tenantController.updateMyProfile
);

router.get('/features', tenantController.getFeatures);
router.use('/integrations', integrationRoutes);
router.get('/settings', tenantSettingsController.getSettings);
router.get('/settings/:key', tenantSettingsController.getSetting);
router.put('/settings/:key', tenantSettingsController.updateSetting);

module.exports = router;
