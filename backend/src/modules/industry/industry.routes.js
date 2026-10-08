const express = require('express');
const industryController = require('./industry.controller');
const industryRepository = require('./industry.repository');
const { auth } = require('../../common/middlewares/auth');
const { createCourseSchema, createFieldVisitSchema, validate } = require('./industry.validation');
const { requireTenantNavigationPermission } = require('../../common/middlewares/permissions');

const router = express.Router();

router.use(auth);

function requireFeature(code) {
  return async (req, res, next) => {
    if (req.auth.type === 'platform') return next();
    try {
      const r = await industryRepository.checkFeatureEnabled(req.auth, code);
      if (!r.rowCount) {
        return res.status(403).json({
          success: false,
          error: { code: 'MODULE_DISABLED', message: `Module ${code} is not enabled for this client` }
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

// Education
router.get('/education/courses', requireFeature('education'), requireTenantNavigationPermission('industry', 'customers', 'view'), industryController.getCourses);
router.post('/education/courses', requireFeature('education'), requireTenantNavigationPermission('industry', 'customers', 'create'), validate(createCourseSchema), industryController.createCourse);
router.get('/education/applications', requireFeature('education'), requireTenantNavigationPermission('industry', 'customers', 'view'), industryController.getApplications);

// Banking
router.get('/banking/customers', requireFeature('banking'), requireTenantNavigationPermission('industry', 'customers', 'view'), industryController.getCustomers);
router.get('/banking/kyc', requireFeature('banking'), requireTenantNavigationPermission('industry', 'kyc', 'view'), industryController.getKyc);
router.get('/banking/loans', requireFeature('banking'), requireTenantNavigationPermission('industry', 'loans', 'view'), industryController.getLoans);

// Field Sales
router.get('/field-sales/visits', requireFeature('field_sales'), requireTenantNavigationPermission('field_sales', ['field-activities', 'visit-tracking'], 'view'), industryController.getVisits);
router.post('/field-sales/visits', requireFeature('field_sales'), requireTenantNavigationPermission('field_sales', ['field-activities', 'visit-tracking'], 'create'), validate(createFieldVisitSchema), industryController.createVisit);
router.get('/field-sales/orders', requireFeature('field_sales'), requireTenantNavigationPermission('field_sales', ['field-activities', 'visit-tracking'], 'view'), industryController.getOrders);
router.get('/field-sales/targets', requireFeature('field_sales'), requireTenantNavigationPermission('field_sales', ['field-activities', 'visit-tracking'], 'view'), industryController.getTargets);

module.exports = router;
