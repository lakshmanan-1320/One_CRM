/**
 * src/modules/platform/platformDepartments.repository.js
 *
 * Repository for platform departments in the Master Database (Unified_CRM).
 */

const masterDb = require('../../infrastructure/masterDb');

async function findAllDepartments(includeInactive = false) {
  let query = `
    SELECT
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      created_at,
      updated_at
    FROM platform_departments
  `;

  if (!includeInactive) {
    query += ` WHERE is_active = true `;
  }

  query += ` ORDER BY department_name ASC`;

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
      created_at,
      updated_at
    FROM platform_departments
    WHERE department_code = $1
    `,
    [departmentCode]
  );
}

async function createDepartment({ department_name, department_code, description, is_active = true }) {
  return masterDb.query(
    `
    INSERT INTO platform_departments (
      department_name,
      department_code,
      description,
      is_active
    )
    VALUES ($1, $2, $3, $4)
    RETURNING
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      created_at,
      updated_at
    `,
    [department_name, department_code, description || null, is_active]
  );
}

async function updateDepartment(departmentId, { department_name, department_code, description, is_active }) {
  const fields = [];
  const values = [];
  let index = 1;

  if (department_name !== undefined) {
    fields.push(`department_name = $${index++}`);
    values.push(department_name);
  }
  if (department_code !== undefined) {
    fields.push(`department_code = $${index++}`);
    values.push(department_code);
  }
  if (description !== undefined) {
    fields.push(`description = $${index++}`);
    values.push(description);
  }
  if (is_active !== undefined) {
    fields.push(`is_active = $${index++}`);
    values.push(is_active);
  }

  if (fields.length === 0) {
    return findDepartmentById(departmentId);
  }

  values.push(departmentId);
  const query = `
    UPDATE platform_departments
    SET ${fields.join(', ')}
    WHERE department_id = $${index}
    RETURNING
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      created_at,
      updated_at
  `;

  return masterDb.query(query, values);
}

async function updateDepartmentStatus(departmentId, isActive) {
  return masterDb.query(
    `
    UPDATE platform_departments
    SET is_active = $1
    WHERE department_id = $2
    RETURNING
      department_id,
      department_name,
      department_code,
      description,
      is_active,
      created_at,
      updated_at
    `,
    [isActive, departmentId]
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
