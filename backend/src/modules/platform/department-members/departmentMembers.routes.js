/**
 * src/modules/platform/department-members/departmentMembers.routes.js
 *
 * Routes for platform department members management.
 */

const express = require('express');
const departmentMembersController = require('./departmentMembers.controller');
const {
  addDepartmentMemberSchema,
  updateDepartmentMemberSchema,
  updateDepartmentMemberStatusSchema,
  validate,
} = require('./departmentMembers.validation');

const router = express.Router({ mergeParams: true });

router.get(
  '/:departmentId/members',
  departmentMembersController.listMembers
);

router.get(
  '/:departmentId/available-users',
  departmentMembersController.listAvailableUsers
);

router.post(
  '/:departmentId/members',
  validate(addDepartmentMemberSchema),
  departmentMembersController.addMember
);

router.put(
  '/:departmentId/members/:memberId',
  validate(updateDepartmentMemberSchema),
  departmentMembersController.updateMember
);

router.patch(
  '/:departmentId/members/:memberId/status',
  validate(updateDepartmentMemberStatusSchema),
  departmentMembersController.updateMemberStatus
);

router.delete(
  '/:departmentId/members/:memberId',
  departmentMembersController.removeMember
);

module.exports = router;
