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
const { requirePanel } = require('../../../common/middlewares/auth');

const router = express.Router();

router.get('/', departmentsController.listDepartments);
router.get('/:departmentId', departmentsController.getDepartment);
router.post(
  '/',
  requirePanel('super_admin'),
  validate(createDepartmentSchema),
  departmentsController.createDepartment
);
router.put(
  '/:departmentId',
  requirePanel('super_admin'),
  validate(updateDepartmentSchema),
  departmentsController.updateDepartment
);
router.patch(
  '/:departmentId/status',
  requirePanel('super_admin'),
  validate(updateDepartmentStatusSchema),
  departmentsController.updateDepartmentStatus
);

module.exports = router;

