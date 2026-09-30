/**
 * src/modules/platform/department-members/departmentMembers.controller.js
 *
 * Controller for platform department members management endpoints.
 */

const departmentMembersService = require('./departmentMembers.service');
const { ok, created } = require('../../../common/utils/http');

async function listMembers(req, res, next) {
  try {
    const { departmentId } = req.params;
    const includeInactive =
      req.query.includeInactive === 'true' || req.query.include_inactive === 'true';
    const members = await departmentMembersService.getDepartmentMembers(
      departmentId,
      includeInactive
    );
    return ok(res, members);
  } catch (err) {
    next(err);
  }
}

async function listAvailableUsers(req, res, next) {
  try {
    const { departmentId } = req.params;
    const availableUsers =
      await departmentMembersService.getAvailableUsersForDepartment(departmentId);
    return ok(res, availableUsers);
  } catch (err) {
    next(err);
  }
}

async function addMember(req, res, next) {
  try {
    const { departmentId } = req.params;
    const member = await departmentMembersService.addDepartmentMember(
      req.auth,
      departmentId,
      req.body
    );
    return created(res, member);
  } catch (err) {
    next(err);
  }
}

async function updateMember(req, res, next) {
  try {
    const { departmentId, memberId } = req.params;
    const member = await departmentMembersService.updateDepartmentMember(
      req.auth,
      departmentId,
      memberId,
      req.body
    );
    return ok(res, member);
  } catch (err) {
    next(err);
  }
}

async function updateMemberStatus(req, res, next) {
  try {
    const { departmentId, memberId } = req.params;
    const { is_active } = req.body;
    const member = await departmentMembersService.updateDepartmentMemberStatus(
      req.auth,
      departmentId,
      memberId,
      is_active
    );
    return ok(res, member);
  } catch (err) {
    next(err);
  }
}

async function removeMember(req, res, next) {
  try {
    const { departmentId, memberId } = req.params;
    const result = await departmentMembersService.removeDepartmentMember(
      req.auth,
      departmentId,
      memberId
    );
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listMembers,
  listAvailableUsers,
  addMember,
  updateMember,
  updateMemberStatus,
  removeMember,
};
