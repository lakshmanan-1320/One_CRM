const express = require('express');
const industryController = require('./industry.controller');
const industryRepository = require('./industry.repository');
const { auth } = require('../../common/middlewares/auth');
const { createCourseSchema, createFieldVisitSchema, validate } = require('./industry.validation');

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
router.get('/education/courses', requireFeature('education'), industryController.getCourses);
router.post('/education/courses', requireFeature('education'), validate(createCourseSchema), industryController.createCourse);
router.get('/education/applications', requireFeature('education'), industryController.getApplications);

// Banking
router.get('/banking/customers', requireFeature('banking'), industryController.getCustomers);
router.get('/banking/kyc', requireFeature('banking'), industryController.getKyc);
router.get('/banking/loans', requireFeature('banking'), industryController.getLoans);

// Field Sales
router.get('/field-sales/visits', requireFeature('field_sales'), industryController.getVisits);
router.post('/field-sales/visits', requireFeature('field_sales'), validate(createFieldVisitSchema), industryController.createVisit);
router.get('/field-sales/orders', requireFeature('field_sales'), industryController.getOrders);
router.get('/field-sales/targets', requireFeature('field_sales'), industryController.getTargets);

module.exports = router;
