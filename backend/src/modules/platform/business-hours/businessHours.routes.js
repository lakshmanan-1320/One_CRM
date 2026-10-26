/**
 * backend/src/modules/platform/business-hours/businessHours.routes.js
 * Mounted at /api/platform/business-hours.
 *   Read: Super Admin, or users who can view departments (to pick support hours).
 *   Write: Super Admin only.
 */

const express = require('express');
const service = require('./businessHours.service');
const { businessHoursSchema } = require('./businessHours.validation');
const { validate } = require('../platform.validation');
const { requirePanel } = require('../../../common/middlewares/auth');
const { requirePlatformNavigationPermission } = require('../../../common/middlewares/permissions');
const { ok, created } = require('../../../common/utils/http');

const router = express.Router();

const handle = (fn, responder = ok) => async (req, res, next) => {
  try {
    return responder(res, await fn(req));
  } catch (err) {
    next(err);
  }
};

router.get(
  '/',
  requirePlatformNavigationPermission([
    ['ticket_management', 'support_hours', 'view'],
    ['departments', 'all_departments', 'view'],
  ]),
  handle(() => service.listBusinessHours())
);
router.post('/', requirePanel('super_admin'), validate(businessHoursSchema), handle((req) => service.createBusinessHours(req.auth, req.body), created));
router.put('/:id', requirePanel('super_admin'), validate(businessHoursSchema), handle((req) => service.updateBusinessHours(req.auth, req.params.id, req.body)));
router.patch('/:id/default', requirePanel('super_admin'), handle((req) => service.makeDefault(req.auth, req.params.id)));
router.delete('/:id', requirePanel('super_admin'), handle((req) => service.deleteBusinessHours(req.auth, req.params.id)));

module.exports = router;
