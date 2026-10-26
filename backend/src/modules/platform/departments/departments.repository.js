/**
 * src/modules/platform/departments/departments.repository.js
 *
 * Repository for platform departments in the Master Database (Unified_CRM).
 */

const masterDb = require('../../../infrastructure/masterDb');

async function findAllDepartments(includeInactive = false) {
  let query = `
    SELECT
      d.department_id,
      d.department_name,
      d.department_code,
      d.description,
      d.is_active,
      d.business_hours_id,
      bh.name AS business_hours_name,
      bh.is_24x7 AS business_hours_is_24x7,
      d.handover_policy,
      d.handover_grace_minutes,
      d.created_at,
      d.updated_at,
      COUNT(m.department_member_id) FILTER (WHERE m.is_active = true)::int AS active_member_count,
      COUNT(m.department_member_id)::int AS total_member_count
    FROM platform_departments d
    LEFT JOIN platform_department_members m ON m.department_id = d.department_id
    LEFT JOIN platform_business_hours bh ON bh.business_hours_id = d.business_hours_id
  `;

  if (!includeInactive) {
    query += ` WHERE d.is_active = true `;
  }

  query += `
    GROUP BY d.department_id, bh.business_hours_id
    ORDER BY d.department_name ASC
  `;

  return masterDb.query(query);
}

async function findDepartmentById(departmentId) {
  return masterDb.query(
    `
    SELECT
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      business_hours_id,
      handover_policy,
      handover_grace_minutes,
      created_at,
      updated_at
    FROM platform_departments
    WHERE department_id = $1
    `,
    [departmentId]
  );
}

async function findDepartmentByCode(departmentCode) {
  return masterDb.query(
    `
    SELECT
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      business_hours_id,
      handover_policy,
      handover_grace_minutes,
      created_at,
      updated_at
    FROM platform_departments
    WHERE LOWER(department_code) = LOWER($1)
    `,
    [departmentCode]
  );
}

async function createDepartment({
  department_name,
  department_code,
  description,
  is_active = true,
  business_hours_id = null,
  handover_policy = 'NONE',
  handover_grace_minutes = 15,
}) {
  return masterDb.query(
    `
    INSERT INTO platform_departments (
      department_name,
      department_code,
      description,
      is_active,
      business_hours_id,
      handover_policy,
      handover_grace_minutes
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      business_hours_id,
      handover_policy,
      handover_grace_minutes,
      created_at,
      updated_at
    `,
    [department_name, department_code, description, is_active, business_hours_id, handover_policy, handover_grace_minutes]
  );
}

async function updateDepartment(departmentId, updateData) {
  const allowedKeys = [
    'department_name',
    'department_code',
    'description',
    'is_active',
    'business_hours_id',
    'handover_policy',
    'handover_grace_minutes',
  ];
  const setClauses = [];
  const values = [departmentId];
  let paramIndex = 2;

  for (const key of allowedKeys) {
    if (updateData[key] !== undefined) {
      setClauses.push(`${key} = $${paramIndex}`);
      values.push(updateData[key]);
      paramIndex++;
    }
  }

  if (setClauses.length === 0) {
    return findDepartmentById(departmentId);
  }

  const query = `
    UPDATE platform_departments
    SET ${setClauses.join(', ')}
    WHERE department_id = $1
    RETURNING
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      business_hours_id,
      handover_policy,
      handover_grace_minutes,
      created_at,
      updated_at
  `;

  return masterDb.query(query, values);
}

async function updateDepartmentStatus(departmentId, isActive) {
  return masterDb.query(
    `
    UPDATE platform_departments
    SET is_active = $2
    WHERE department_id = $1
    RETURNING
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      business_hours_id,
      handover_policy,
      handover_grace_minutes,
      created_at,
      updated_at
    `,
    [departmentId, isActive]
  );
}

module.exports = {
  findAllDepartments,
  findDepartmentById,
  findDepartmentByCode,
  createDepartment,
  updateDepartment,
  updateDepartmentStatus,
};
