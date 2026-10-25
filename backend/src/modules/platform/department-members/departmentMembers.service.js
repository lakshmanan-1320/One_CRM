/**
 * src/modules/platform/department-members/departmentMembers.service.js
 *
 * Business logic service for platform department member management.
 */

const ApiError = require('../../../common/errors/ApiError');
const departmentMembersRepository = require('./departmentMembers.repository');
const departmentsRepository = require('../departments/departments.repository');
const platformRepository = require('../platform.repository');
const { audit } = require('../../../common/services/audit.service');

async function ensureDepartmentExists(departmentId) {
  const dept = await departmentsRepository.findDepartmentById(departmentId);
  if (!dept.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }
  return dept.rows[0];
}

async function getDepartmentMembers(departmentId, includeInactive = true) {
  await ensureDepartmentExists(departmentId);
  const result = await departmentMembersRepository.findMembersByDepartmentId(
    departmentId,
    includeInactive
  );
  return result.rows;
}

async function getMemberById(departmentMemberId) {
  const result = await departmentMembersRepository.findMemberById(departmentMemberId);
  if (!result.rowCount) {
    throw ApiError.notFound('Department member not found', 'MEMBER_NOT_FOUND');
  }
  return result.rows[0];
}

async function getAvailableUsersForDepartment(departmentId) {
  await ensureDepartmentExists(departmentId);
  const result = await departmentMembersRepository.findAvailableUsersForDepartment(departmentId);
  return result.rows;
}

async function addDepartmentMember(auth, departmentId, payload) {
  const department = await ensureDepartmentExists(departmentId);

  const { platform_user_id, is_active = true, is_eligible_for_assignment = true, max_workload = 5 } = payload;

  if (!platform_user_id) {
    throw ApiError.badRequest('platform_user_id is required', 'VALIDATION_ERROR');
  }

  // Verify platform user exists and is active
  const userCheck = await platformRepository.findPlatformUserById(platform_user_id);
  if (!userCheck.rowCount) {
    throw ApiError.notFound('Platform user not found', 'USER_NOT_FOUND');
  }

  const user = userCheck.rows[0];
  if (user.platform_user_status !== 'active') {
    throw ApiError.badRequest(
      `Cannot add inactive user "${user.platform_user_name}" to department`,
      'USER_INACTIVE'
    );
  }

  // Prevent duplicate membership in the same department
  const existingMembership = await departmentMembersRepository.findMembership(
    departmentId,
    platform_user_id
  );
  if (existingMembership.rowCount > 0) {
    throw ApiError.conflict(
      `User "${user.platform_user_name}" is already a member of this department`,
      'MEMBER_ALREADY_EXISTS'
    );
  }

  const isManager = user.role === 'manager';
  const defaultMaxWorkload = isManager ? 0 : 5;
  const defaultIsEligible = isManager ? false : true;

  // Validate max_workload range (0 to 100)
  const workloadNum = max_workload !== undefined ? Number(max_workload) : defaultMaxWorkload;
  if (isNaN(workloadNum) || workloadNum < 0 || workloadNum > 100) {
    throw ApiError.badRequest('max_workload must be an integer between 0 and 100', 'VALIDATION_ERROR');
  }

  const eligibleVal = is_eligible_for_assignment !== undefined ? Boolean(is_eligible_for_assignment) : defaultIsEligible;

  // Remove user from any previous departments to ensure single active department routing
  await departmentMembersRepository.deleteOtherDepartmentMemberships(platform_user_id, departmentId);


  const result = await departmentMembersRepository.addMember({
    department_id: departmentId,
    platform_user_id,
    is_active: is_active !== false,
    is_eligible_for_assignment: eligibleVal,
    max_workload: workloadNum,
  });

  const memberId = result.rows[0].department_member_id;
  const fullMember = await getMemberById(memberId);

  // Audit logging
  await audit(
    { auth },
    'DEPARTMENT_MEMBER_ADDED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT_MEMBER',
    memberId,
    {
      department_id: departmentId,
      department_name: department.department_name,
      platform_user_id,
      platform_user_name: user.platform_user_name,
      is_eligible_for_assignment: fullMember.is_eligible_for_assignment,
      max_workload: fullMember.max_workload,
      is_active: fullMember.is_active,
    }
  );

  return fullMember;
}

async function updateDepartmentMember(auth, departmentId, departmentMemberId, payload) {
  await ensureDepartmentExists(departmentId);
  const currentMember = await getMemberById(departmentMemberId);

  if (currentMember.department_id !== departmentId) {
    throw ApiError.badRequest('Member does not belong to the specified department', 'INVALID_DEPARTMENT_MEMBER');
  }

  const updateFields = {};

  if (payload.is_eligible_for_assignment !== undefined) {
    updateFields.is_eligible_for_assignment = Boolean(payload.is_eligible_for_assignment);
  }

  if (payload.max_workload !== undefined) {
    const workloadNum = Number(payload.max_workload);
    if (isNaN(workloadNum) || workloadNum < 0 || workloadNum > 100) {
      throw ApiError.badRequest('max_workload must be an integer between 0 and 100', 'VALIDATION_ERROR');
    }
    updateFields.max_workload = workloadNum;
  }

  if (payload.is_active !== undefined) {
    updateFields.is_active = Boolean(payload.is_active);
  }

  if (payload.receives_unassigned_alerts !== undefined) {
    updateFields.receives_unassigned_alerts = Boolean(payload.receives_unassigned_alerts);
  }

  await departmentMembersRepository.updateMember(departmentMemberId, updateFields);
  const updated = await getMemberById(departmentMemberId);

  // Audit logging
  await audit(
    { auth },
    'DEPARTMENT_MEMBER_UPDATED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT_MEMBER',
    departmentMemberId,
    {
      department_id: departmentId,
      department_name: currentMember.department_name,
      platform_user_id: currentMember.platform_user_id,
      platform_user_name: currentMember.platform_user_name,
      old_values: {
        is_eligible_for_assignment: currentMember.is_eligible_for_assignment,
        max_workload: currentMember.max_workload,
        is_active: currentMember.is_active,
      },
      new_values: updateFields,
    }
  );

  return updated;
}

async function updateDepartmentMemberStatus(auth, departmentId, departmentMemberId, isActive) {
  await ensureDepartmentExists(departmentId);
  const currentMember = await getMemberById(departmentMemberId);

  if (currentMember.department_id !== departmentId) {
    throw ApiError.badRequest('Member does not belong to the specified department', 'INVALID_DEPARTMENT_MEMBER');
  }

  await departmentMembersRepository.updateMemberStatus(departmentMemberId, isActive);
  const updated = await getMemberById(departmentMemberId);

  // Audit logging
  await audit(
    { auth },
    'DEPARTMENT_MEMBER_STATUS_CHANGED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT_MEMBER',
    departmentMemberId,
    {
      department_id: departmentId,
      department_name: currentMember.department_name,
      platform_user_id: currentMember.platform_user_id,
      platform_user_name: currentMember.platform_user_name,
      previous_status: currentMember.is_active,
      new_status: isActive,
    }
  );

  return updated;
}

async function removeDepartmentMember(auth, departmentId, departmentMemberId) {
  await ensureDepartmentExists(departmentId);
  const currentMember = await getMemberById(departmentMemberId);

  if (currentMember.department_id !== departmentId) {
    throw ApiError.badRequest('Member does not belong to the specified department', 'INVALID_DEPARTMENT_MEMBER');
  }

  await departmentMembersRepository.removeMember(departmentMemberId);

  // Audit logging
  await audit(
    { auth },
    'DEPARTMENT_MEMBER_REMOVED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT_MEMBER',
    departmentMemberId,
    {
      department_id: departmentId,
      department_name: currentMember.department_name,
      platform_user_id: currentMember.platform_user_id,
      platform_user_name: currentMember.platform_user_name,
    }
  );

  return { success: true, department_member_id: departmentMemberId };
}

module.exports = {
  getDepartmentMembers,
  getMemberById,
  getAvailableUsersForDepartment,
  addDepartmentMember,
  updateDepartmentMember,
  updateDepartmentMemberStatus,
  removeDepartmentMember,
};
