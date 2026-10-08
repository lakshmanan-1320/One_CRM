/**
 * src/modules/platform/departments/departments.routes.js
 *
 * Routes for platform department management.
 */

const express = require('express');
const departmentsController = require('./departments.controller');
const {
  createDepartmentSchema,
  updateDepartmentSchema,
  updateDepartmentStatusSchema,
  validate,
} = require('./departments.validation');
const { requirePlatformNavigationPermission } = require('../../../common/middlewares/permissions');

const router = express.Router();

router.get('/', requirePlatformNavigationPermission('departments', 'all_departments', 'view'), departmentsController.listDepartments);
router.get('/:departmentId', requirePlatformNavigationPermission('departments', 'all_departments', 'view'), departmentsController.getDepartment);
router.post(
  '/',
  requirePlatformNavigationPermission('departments', 'all_departments', 'create'),
  validate(createDepartmentSchema),
  departmentsController.createDepartment
);
router.put(
  '/:departmentId',
  requirePlatformNavigationPermission('departments', 'all_departments', 'edit'),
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

