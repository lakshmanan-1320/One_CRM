/**
 * src/modules/platform/department-members/departmentMembers.repository.js
 *
 * Repository for platform department members in Master Database (Unified_CRM).
 */

const masterDb = require('../../../infrastructure/masterDb');

async function findMembersByDepartmentId(departmentId, includeInactive = true) {
  let query = `
    SELECT
      m.department_member_id,
      m.department_id,
      m.platform_user_id,
      m.is_active,
      m.is_eligible_for_assignment,
      m.receives_unassigned_alerts,
      m.max_workload,
      m.created_at,
      m.updated_at,
      u.platform_user_name,
      u.platform_user_email,
      u.role,
      u.platform_user_status
    FROM platform_department_members m
    INNER JOIN platform_users u ON u.platform_user_id = m.platform_user_id
    WHERE m.department_id = $1
  `;

  const params = [departmentId];

  if (!includeInactive) {
    query += ` AND m.is_active = true `;
  }

  query += ` ORDER BY m.created_at ASC `;

  return masterDb.query(query, params);
}

async function findMemberById(departmentMemberId) {
  return masterDb.query(
    `
    SELECT
      m.department_member_id,
      m.department_id,
      m.platform_user_id,
      m.is_active,
      m.is_eligible_for_assignment,
      m.receives_unassigned_alerts,
      m.max_workload,
      m.created_at,
      m.updated_at,
      u.platform_user_name,
      u.platform_user_email,
      u.role,
      u.platform_user_status,
      d.department_name,
      d.department_code
    FROM platform_department_members m
    INNER JOIN platform_users u ON u.platform_user_id = m.platform_user_id
    INNER JOIN platform_departments d ON d.department_id = m.department_id
    WHERE m.department_member_id = $1
    `,
    [departmentMemberId]
  );
}

async function findMembership(departmentId, platformUserId) {
  return masterDb.query(
    `
    SELECT
      department_member_id,
      department_id,
      platform_user_id,
      is_active,
      is_eligible_for_assignment,
      max_workload
    FROM platform_department_members
    WHERE department_id = $1 AND platform_user_id = $2
    `,
    [departmentId, platformUserId]
  );
}

async function findAvailableUsersForDepartment(departmentId) {
  return masterDb.query(
    `
    SELECT
      u.platform_user_id,
      u.platform_user_name,
      u.platform_user_email,
      u.role,
      u.platform_user_status
    FROM platform_users u
    WHERE u.platform_user_status = 'active'
      AND u.role <> 'super_admin'
      AND u.platform_user_id NOT IN (
        SELECT m.platform_user_id
        FROM platform_department_members m
        WHERE m.department_id = $1
      )
    ORDER BY u.platform_user_name ASC
    `,
    [departmentId]
  );
}

async function addMember({
  department_id,
  platform_user_id,
  is_active = true,
  is_eligible_for_assignment = true,
  max_workload = 5,
}) {
  return masterDb.query(
    `
    INSERT INTO platform_department_members (
      department_id,
      platform_user_id,
      is_active,
      is_eligible_for_assignment,
      max_workload
    )
    VALUES ($1, $2, $3, $4, $5)
    RETURNING
      department_member_id,
      department_id,
      platform_user_id,
      is_active,
      is_eligible_for_assignment,
      max_workload,
      created_at,
      updated_at
    `,
    [
      department_id,
      platform_user_id,
      is_active !== false,
      is_eligible_for_assignment !== false,
      max_workload,
    ]
  );
}

async function updateMember(departmentMemberId, updateFields) {
  const allowedKeys = ['is_eligible_for_assignment', 'max_workload', 'is_active', 'receives_unassigned_alerts'];
  const setClauses = [];
  const values = [departmentMemberId];
  let paramIdx = 2;

  for (const key of allowedKeys) {
    if (updateFields[key] !== undefined) {
      setClauses.push(`${key} = $${paramIdx}`);
      values.push(updateFields[key]);
      paramIdx++;
    }
  }

  if (setClauses.length === 0) {
    return findMemberById(departmentMemberId);
  }

  const query = `
    UPDATE platform_department_members
    SET ${setClauses.join(', ')}
    WHERE department_member_id = $1
    RETURNING
      department_member_id,
      department_id,
      platform_user_id,
      is_active,
      is_eligible_for_assignment,
      max_workload,
      created_at,
      updated_at
  `;

  return masterDb.query(query, values);
}

async function updateMemberStatus(departmentMemberId, isActive) {
  return masterDb.query(
    `
    UPDATE platform_department_members
    SET is_active = $2
    WHERE department_member_id = $1
    RETURNING
      department_member_id,
      department_id,
      platform_user_id,
      is_active,
      is_eligible_for_assignment,
      max_workload,
      created_at,
      updated_at
    `,
    [departmentMemberId, isActive]
  );
}

async function removeMember(departmentMemberId) {
  return masterDb.query(
    `
    DELETE FROM platform_department_members
    WHERE department_member_id = $1
    RETURNING department_member_id, department_id, platform_user_id
    `,
    [departmentMemberId]
  );
}

async function deleteOtherDepartmentMemberships(platformUserId, excludeDepartmentId) {
  return masterDb.query(
    `DELETE FROM platform_department_members WHERE platform_user_id = $1 AND ($2::uuid IS NULL OR department_id <> $2::uuid)`,
    [platformUserId, excludeDepartmentId || null]
  );
}

module.exports = {
  findMembersByDepartmentId,
  findMemberById,
  findMembership,
  findAvailableUsersForDepartment,
  addMember,
  updateMember,
  updateMemberStatus,
  removeMember,
  deleteOtherDepartmentMemberships,
};

