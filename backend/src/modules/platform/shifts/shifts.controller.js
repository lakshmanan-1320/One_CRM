/**
 * src/modules/platform/shifts/shifts.controller.js
 *
 * Controller for dynamic Shift Management endpoints.
 */

const shiftsService = require('./shifts.service');
const shiftDistributionService = require('./shiftDistribution.service');
const { ok, created } = require('../../../common/utils/http');

async function listShifts(req, res, next) {
  try {
    const includeInactive =
      req.query.includeInactive === 'true' || req.query.include_inactive === 'true';
    const search = req.query.search || '';
    const shifts = await shiftsService.listShifts({ includeInactive, search });
    return ok(res, shifts);
  } catch (err) {
    next(err);
  }
}

async function getShift(req, res, next) {
  try {
    const { shiftId } = req.params;
    const shift = await shiftsService.getShiftById(shiftId);
    return ok(res, shift);
  } catch (err) {
    next(err);
  }
}

async function createShift(req, res, next) {
  try {
    const shift = await shiftsService.createShift(req.body);
    return created(res, shift);
  } catch (err) {
    next(err);
  }
}

async function updateShift(req, res, next) {
  try {
    const { shiftId } = req.params;
    const shift = await shiftsService.updateShift(shiftId, req.body);
    return ok(res, shift);
  } catch (err) {
    next(err);
  }
}

async function updateShiftStatus(req, res, next) {
  try {
    const { shiftId } = req.params;
    const { is_active } = req.body;
    const shift = await shiftsService.toggleShiftStatus(shiftId, is_active);
    return ok(res, shift);
  } catch (err) {
    next(err);
  }
}

async function deleteShift(req, res, next) {
  try {
    const { shiftId } = req.params;
    await shiftsService.deleteShift(shiftId);
    return ok(res, { message: 'Shift deleted successfully' });
  } catch (err) {
    next(err);
  }
}

async function listShiftMembers(req, res, next) {
  try {
    const { shiftId } = req.params;
    const includeInactive =
      req.query.includeInactive === 'true' || req.query.include_inactive === 'true';
    const members = await shiftsService.listShiftMembers(shiftId, { includeInactive });
    return ok(res, members);
  } catch (err) {
    next(err);
  }
}

async function listAvailableUsers(req, res, next) {
  try {
    const { shiftId } = req.params;
    const users = await shiftsService.listAvailableUsers(shiftId);
    return ok(res, users);
  } catch (err) {
    next(err);
  }
}

async function assignMember(req, res, next) {
  try {
    const { shiftId } = req.params;
    const member = await shiftsService.assignMemberToShift(shiftId, req.body);
    return created(res, member);
  } catch (err) {
    next(err);
  }
}

async function updateMemberAssignment(req, res, next) {
  try {
    const { shiftId, userShiftId } = req.params;
    const updated = await shiftsService.updateMemberAssignment(shiftId, userShiftId, req.body);
    return ok(res, updated);
  } catch (err) {
    next(err);
  }
}

async function removeMemberAssignment(req, res, next) {
  try {
    const { shiftId, userShiftId } = req.params;
    await shiftsService.removeMemberAssignment(shiftId, userShiftId);
    return ok(res, { message: 'Shift assignment removed successfully' });
  } catch (err) {
    next(err);
  }
}

async function getUserDutyStatus(req, res, next) {
  try {
    const { userId } = req.params;
    const referenceDate = req.query.date ? new Date(req.query.date) : new Date();
    const duty = await shiftsService.isUserCurrentlyOnShift(userId, referenceDate);
    return ok(res, duty);
  } catch (err) {
    next(err);
  }
}

async function getOnDutyUsers(req, res, next) {
  try {
    const { departmentId, shiftId, date } = req.query;
    const referenceDate = date ? new Date(date) : new Date();
    const users = await shiftsService.getOnDutyUsers({
      departmentId,
      shiftId,
      referenceDate,
    });
    return ok(res, users);
  } catch (err) {
    next(err);
  }
}

async function listDepartments(req, res, next) {
  try {
    const departments = await shiftsService.listDepartmentsForShiftAssignment();
    return ok(res, departments);
  } catch (err) {
    next(err);
  }
}

async function listDepartmentMembers(req, res, next) {
  try {
    const { departmentId } = req.params;
    const members = await shiftsService.listDepartmentMembersForShift(departmentId);
    return ok(res, members);
  } catch (err) {
    next(err);
  }
}

async function assignDepartment(req, res, next) {
  try {
    const { shiftId } = req.params;
    const result = await shiftsService.assignDepartmentToShift(shiftId, req.body);
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function getRoster(req, res, next) {
  try {
    const { departmentId, shiftId, search, dutyStatus } = req.query;
    const roster = await shiftsService.getRoster({
      departmentId,
      shiftId,
      search,
      dutyStatus,
    });
    return ok(res, roster);
  } catch (err) {
    next(err);
  }
}

async function previewDistribution(req, res, next) {
  try {
    return ok(res, await shiftDistributionService.previewDistribution(req.body));
  } catch (err) {
    next(err);
  }
}

async function applyDistribution(req, res, next) {
  try {
    return ok(res, await shiftDistributionService.applyDistribution(req.auth, req.body));
  } catch (err) {
    next(err);
  }
}

async function getRotation(req, res, next) {
  try {
    return ok(res, await shiftDistributionService.getRotation(req.params.departmentId));
  } catch (err) {
    next(err);
  }
}

async function stopRotation(req, res, next) {
  try {
    return ok(res, await shiftDistributionService.stopRotation(req.auth, req.params.departmentId));
  } catch (err) {
    next(err);
  }
}

async function bulkAssignMembers(req, res, next) {
  try {
    return ok(res, await shiftDistributionService.bulkAssign(req.auth, req.params.shiftId, req.body));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  previewDistribution,
  applyDistribution,
  getRotation,
  stopRotation,
  bulkAssignMembers,
  listShifts,
  getShift,
  createShift,
  updateShift,
  updateShiftStatus,
  deleteShift,
  listShiftMembers,
  listAvailableUsers,
  assignMember,
  updateMemberAssignment,
  removeMemberAssignment,
  getUserDutyStatus,
  getOnDutyUsers,
  listDepartments,
  listDepartmentMembers,
  assignDepartment,
  getRoster,
};
