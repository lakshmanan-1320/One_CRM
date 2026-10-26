/**
 * src/modules/platform/departments/departments.routes.js
 *
 * Routes for platform department management.
 */

const express = require('express');
const departmentsController = require('./departments.controller');
const { getDepartmentCoverage } = require('./departmentCoverage.service');
const {
  createDepartmentSchema,
  updateDepartmentSchema,
  updateDepartmentStatusSchema,
  validate,
} = require('./departments.validation');
const { requirePlatformNavigationPermission } = require('../../../common/middlewares/permissions');

const router = express.Router();

router.get(
  '/',
  requirePlatformNavigationPermission([
    ['departments', 'all_departments', 'view'],
    ['ticket_management', 'support_hours', 'view'],
    ['ticket_management', 'all_tickets', 'view'],
  ]),
  departmentsController.listDepartments
);
router.get(
  '/:departmentId',
  requirePlatformNavigationPermission([
    ['departments', 'all_departments', 'view'],
    ['ticket_management', 'support_hours', 'view'],
    ['ticket_management', 'all_tickets', 'view'],
  ]),
  departmentsController.getDepartment
);

// Shift coverage vs support hours (7 × 24 grid + gaps)
router.get(
  '/:departmentId/coverage',
  requirePlatformNavigationPermission([
    ['departments', 'all_departments', 'view'],
    ['ticket_management', 'support_hours', 'view'],
  ]),
  async (req, res, next) => {
  try {
    res.json({ success: true, data: await getDepartmentCoverage(req.params.departmentId) });
  } catch (err) {
    next(err);
  }
});
router.post(
  '/',
  requirePlatformNavigationPermission('departments', 'all_departments', 'create'),
  validate(createDepartmentSchema),
  departmentsController.createDepartment
);
router.put(
  '/:departmentId',
  requirePlatformNavigationPermission([
    ['departments', 'all_departments', 'edit'],
    ['ticket_management', 'support_hours', 'edit'],
  ]),
  validate(updateDepartmentSchema),
  departmentsController.updateDepartment
);
router.patch(
  '/:departmentId/status',
  requirePlatformNavigationPermission('departments', 'all_departments', 'edit'),
  validate(updateDepartmentStatusSchema),
  departmentsController.updateDepartmentStatus
);

module.exports = router;

