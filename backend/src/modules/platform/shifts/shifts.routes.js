/**
 * src/modules/platform/shifts/shifts.routes.js
 *
 * Express routes for platform dynamic shift master and employee assignments.
 */

const express = require('express');
const shiftsController = require('./shifts.controller');
const {
  createShiftSchema,
  updateShiftSchema,
  updateShiftStatusSchema,
  assignShiftMemberSchema,
  updateShiftMemberSchema,
  assignDepartmentToShiftSchema,
  distributeShiftsSchema,
  bulkAssignShiftSchema,
  validate,
} = require('./shifts.validation');
const { requirePlatformNavigationPermission } = require('../../../common/middlewares/permissions');

const router = express.Router();

// ── Duty Calculation Endpoints (Generic / Reusable) ──────────────────────────
// Placed before parameterized /:shiftId routes

router.get(
  '/duty/on-duty-users',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.getOnDutyUsers
);

router.get(
  '/users/:userId/duty-status',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.getUserDutyStatus
);

// ── Roster & Department Endpoints ───────────────────────────────────────────

router.get(
  '/roster',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.getRoster
);

router.get(
  '/departments',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.listDepartments
);

router.get(
  '/departments/:departmentId/members',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.listDepartmentMembers
);

// ── Distribute a department across shifts / weekly rotation ─────────────────

router.post(
  '/distribute/preview',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  validate(distributeShiftsSchema),
  shiftsController.previewDistribution
);

router.post(
  '/distribute/apply',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'edit'),
  validate(distributeShiftsSchema),
  shiftsController.applyDistribution
);

router.get(
  '/rotations/:departmentId',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.getRotation
);

router.delete(
  '/rotations/:departmentId',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'edit'),
  shiftsController.stopRotation
);

// ── Shift Master CRUD ────────────────────────────────────────────────────────

router.get(
  '/',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.listShifts
);

router.post(
  '/',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'create'),
  validate(createShiftSchema),
  shiftsController.createShift
);

router.get(
  '/:shiftId',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.getShift
);

router.put(
  '/:shiftId',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'edit'),
  validate(updateShiftSchema),
  shiftsController.updateShift
);

router.patch(
  '/:shiftId/status',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'edit'),
  validate(updateShiftStatusSchema),
  shiftsController.updateShiftStatus
);

router.delete(
  '/:shiftId',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'delete'),
  shiftsController.deleteShift
);

// ── Shift Member Assignments ─────────────────────────────────────────────────

router.get(
  '/:shiftId/members',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.listShiftMembers
);

router.get(
  '/:shiftId/available-users',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'view'),
  shiftsController.listAvailableUsers
);

router.post(
  '/:shiftId/members',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'create'),
  validate(assignShiftMemberSchema),
  shiftsController.assignMember
);

router.post(
  '/:shiftId/members/bulk',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'create'),
  validate(bulkAssignShiftSchema),
  shiftsController.bulkAssignMembers
);

router.post(
  '/:shiftId/assign-department',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'create'),
  validate(assignDepartmentToShiftSchema),
  shiftsController.assignDepartment
);

router.put(
  '/:shiftId/members/:userShiftId',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'edit'),
  validate(updateShiftMemberSchema),
  shiftsController.updateMemberAssignment
);

router.delete(
  '/:shiftId/members/:userShiftId',
  requirePlatformNavigationPermission('shifts', 'all_shifts', 'delete'),
  shiftsController.removeMemberAssignment
);

module.exports = router;
