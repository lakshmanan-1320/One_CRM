/**
 * Referral & Eye Camp Tracking routes.
 * Mounted by industry.routes.js under /api/industry (auth already applied).
 *
 * Every route checks:
 *   1. the module entitlement for the workspace (requireFeature)
 *   2. the user's Healthcare submenu permission (view/create/edit)
 */

const express = require('express');
const { requireFeature } = require('../../../common/middlewares/feature.middleware');
const { requireTenantNavigationPermission } = require('../../../common/middlewares/permissions');
const referrersController = require('./referrers.controller');
const referralsController = require('./referrals.controller');
const eyeCampsController = require('./eyeCamps.controller');
const referralReportsController = require('./referralReports.controller');
const v = require('./referral.validation');
const { MODULE_CODES, MENU_KEY, SUBMENU_KEYS } = require('./referral.constants');

const router = express.Router();

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
for (const param of ['referrerId', 'referralId', 'eyeCampId', 'campRegistrationId']) {
  router.param(param, (req, res, next, value) => {
    if (UUID_PATTERN.test(value)) return next();
    return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: `The ${param} in the address is not valid.` } });
  });
}

const referrersEnabled = requireFeature(MODULE_CODES.REFERRERS, { exact: true });
const referralsEnabled = requireFeature(MODULE_CODES.REFERRALS, { exact: true });
const reportsEnabled = requireFeature(MODULE_CODES.REFERRAL_REPORTS, { exact: true });
const eyeCampsEnabled = requireFeature(MODULE_CODES.EYE_CAMPS, { exact: true });

const can = (submenuKey, action) => requireTenantNavigationPermission(MENU_KEY, submenuKey, action);

// ---------- Referrers ----------
router.get('/healthcare/referrers', referrersEnabled, can(SUBMENU_KEYS.REFERRERS, 'view'),
  v.validateQuery(v.referrerListQuerySchema), referrersController.listReferrers);
router.get('/healthcare/referrers/:referrerId', referrersEnabled, can(SUBMENU_KEYS.REFERRERS, 'view'),
  referrersController.getReferrer);
router.post('/healthcare/referrers', referrersEnabled, can(SUBMENU_KEYS.REFERRERS, 'create'),
  v.validate(v.referrerBodySchema), referrersController.createReferrer);
router.put('/healthcare/referrers/:referrerId', referrersEnabled, can(SUBMENU_KEYS.REFERRERS, 'edit'),
  v.validate(v.referrerBodySchema), referrersController.updateReferrer);
router.patch('/healthcare/referrers/:referrerId/status', referrersEnabled, can(SUBMENU_KEYS.REFERRERS, 'edit'),
  v.validate(v.referrerStatusSchema), referrersController.setReferrerStatus);

// ---------- Referrals ----------
router.get('/healthcare/referrals/options', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'view'),
  referralsController.getReferralFormOptions);
router.get('/healthcare/referrals', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'view'),
  v.validateQuery(v.referralListQuerySchema), referralsController.listReferrals);
router.get('/healthcare/referrals/:referralId', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'view'),
  referralsController.getReferral);
router.post('/healthcare/referrals', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'create'),
  v.validate(v.referralCreateSchema), referralsController.createReferral);
router.put('/healthcare/referrals/:referralId', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'edit'),
  v.validate(v.referralUpdateSchema), referralsController.updateReferral);
router.patch('/healthcare/referrals/:referralId/status', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'edit'),
  v.validate(v.referralStatusSchema), referralsController.changeReferralStatus);
router.patch('/healthcare/referrals/:referralId/patient', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'edit'),
  v.validate(v.referralLinkPatientSchema), referralsController.linkReferralPatient);
router.post('/healthcare/referrals/:referralId/follow-ups', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'edit'),
  v.validate(v.referralFollowUpSchema), referralsController.scheduleReferralFollowUp);
router.patch('/healthcare/referrals/:referralId/outcome-shared', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'edit'),
  v.validate(v.referralOutcomeSharedSchema), referralsController.setReferralOutcomeShared);
router.patch('/healthcare/referrals/:referralId/active', referralsEnabled, can(SUBMENU_KEYS.REFERRALS, 'edit'),
  v.validate(v.referralActiveSchema), referralsController.setReferralActive);

// ---------- Eye camps (Ophthalmology) ----------
router.get('/healthcare/ophthalmology/eye-camps/options', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'view'),
  eyeCampsController.getEyeCampFormOptions);
router.get('/healthcare/ophthalmology/eye-camps', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'view'),
  v.validateQuery(v.eyeCampListQuerySchema), eyeCampsController.listEyeCamps);
router.get('/healthcare/ophthalmology/eye-camps/:eyeCampId', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'view'),
  eyeCampsController.getEyeCamp);
router.post('/healthcare/ophthalmology/eye-camps', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'create'),
  v.validate(v.eyeCampBodySchema), eyeCampsController.createEyeCamp);
router.put('/healthcare/ophthalmology/eye-camps/:eyeCampId', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'edit'),
  v.validate(v.eyeCampBodySchema), eyeCampsController.updateEyeCamp);
router.patch('/healthcare/ophthalmology/eye-camps/:eyeCampId/status', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'edit'),
  v.validate(v.eyeCampStatusSchema), eyeCampsController.changeEyeCampStatus);
router.put('/healthcare/ophthalmology/eye-camps/:eyeCampId/staff', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'edit'),
  v.validate(v.eyeCampStaffSchema), eyeCampsController.replaceEyeCampStaff);

router.get('/healthcare/ophthalmology/eye-camps/:eyeCampId/registrations', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'view'),
  v.validateQuery(v.campRegistrationListQuerySchema), eyeCampsController.listCampRegistrations);
router.post('/healthcare/ophthalmology/eye-camps/:eyeCampId/registrations', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'create'),
  v.validate(v.campRegistrationSchema), eyeCampsController.addCampRegistration);
router.post('/healthcare/ophthalmology/eye-camps/:eyeCampId/registrations/import', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'create'),
  v.validate(v.campRegistrationImportSchema), eyeCampsController.importCampRegistrations);
router.put('/healthcare/ophthalmology/eye-camps/:eyeCampId/registrations/:campRegistrationId', eyeCampsEnabled, can(SUBMENU_KEYS.EYE_CAMPS, 'edit'),
  v.validate(v.campRegistrationSchema), eyeCampsController.updateCampRegistration);

// ---------- Reports ----------
const canViewReports = can(SUBMENU_KEYS.REFERRAL_REPORTS, 'view');
const reportQuery = v.validateQuery(v.reportQuerySchema);

router.get('/healthcare/referral-reports/summary', reportsEnabled, canViewReports, reportQuery,
  referralReportsController.getSummary);
router.get('/healthcare/referral-reports/referrers', reportsEnabled, canViewReports, reportQuery,
  referralReportsController.getReferrerPerformance);
router.get('/healthcare/referral-reports/eye-camps', reportsEnabled, eyeCampsEnabled, canViewReports, reportQuery,
  referralReportsController.getEyeCampPerformance);
router.get('/healthcare/referral-reports/pending-contact', reportsEnabled, canViewReports, reportQuery,
  referralReportsController.getPendingFirstContact);
router.get('/healthcare/referral-reports/trend', reportsEnabled, canViewReports, reportQuery,
  referralReportsController.getTrend);

module.exports = router;
