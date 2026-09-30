/**
 * src/modules/platform/platformDepartments.service.js
 *
 * Business logic service for platform department management.
 */

const ApiError = require('../../common/errors/ApiError');
const platformDepartmentsRepository = require('./platformDepartments.repository');
const { audit } = require('../../common/services/audit.service');

function normalizeCode(code) {
  if (!code || typeof code !== 'string') return '';
  return code.trim().toLowerCase();
}

async function getAllDepartments(includeInactive = false) {
  const result = await platformDepartmentsRepository.findAllDepartments(includeInactive);
  return result.rows;
}

async function getDepartmentById(departmentId) {
  const result = await platformDepartmentsRepository.findDepartmentById(departmentId);
  if (!result.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }
  return result.rows[0];
}

async function createDepartment(auth, { department_name, department_code, description, is_active = true }) {
  const cleanName = (department_name || '').trim();
  const cleanCode = normalizeCode(department_code);

  if (!cleanName) {
    throw ApiError.badRequest('Department name is required', 'VALIDATION_ERROR');
  }
  if (!cleanCode) {
    throw ApiError.badRequest('Department code is required', 'VALIDATION_ERROR');
  }

  // Check code uniqueness
  const existing = await platformDepartmentsRepository.findDepartmentByCode(cleanCode);
  if (existing.rowCount > 0) {
    throw ApiError.conflict(
      `Department code "${cleanCode}" is already in use`,
      'DUPLICATE_DEPARTMENT_CODE'
    );
  }

  const result = await platformDepartmentsRepository.createDepartment({
    department_name: cleanName,
    department_code: cleanCode,
    description: description ? description.trim() : null,
    is_active: is_active !== false,
  });

  const createdDept = result.rows[0];

  // Audit logging
  await audit(
    { auth },
    'PLATFORM_DEPARTMENT_CREATED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT',
    createdDept.department_id,
    {
      department_name: createdDept.department_name,
      department_code: createdDept.department_code,
      is_active: createdDept.is_active,
    }
  );

  return createdDept;
}

async function updateDepartment(auth, departmentId, payload) {
  const existing = await platformDepartmentsRepository.findDepartmentById(departmentId);
  if (!existing.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }

  const updateData = {};

  if (payload.department_name !== undefined) {
    const cleanName = payload.department_name.trim();
    if (!cleanName) {
      throw ApiError.badRequest('Department name cannot be empty', 'VALIDATION_ERROR');
    }
    updateData.department_name = cleanName;
  }

  if (payload.department_code !== undefined) {
    const cleanCode = normalizeCode(payload.department_code);
    if (!cleanCode) {
      throw ApiError.badRequest('Department code cannot be empty', 'VALIDATION_ERROR');
    }

    // Check uniqueness if changing code
    if (cleanCode !== existing.rows[0].department_code) {
      const codeCheck = await platformDepartmentsRepository.findDepartmentByCode(cleanCode);
      if (codeCheck.rowCount > 0 && codeCheck.rows[0].department_id !== departmentId) {
        throw ApiError.conflict(
          `Department code "${cleanCode}" is already in use by another department`,
          'DUPLICATE_DEPARTMENT_CODE'
        );
      }
    }
    updateData.department_code = cleanCode;
  }

  if (payload.description !== undefined) {
    updateData.description = payload.description ? payload.description.trim() : null;
  }

  if (payload.is_active !== undefined) {
    updateData.is_active = Boolean(payload.is_active);
  }

  const result = await platformDepartmentsRepository.updateDepartment(departmentId, updateData);
  const updatedDept = result.rows[0];

  await audit(
    { auth },
    'PLATFORM_DEPARTMENT_UPDATED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT',
    departmentId,
    {
      old_data: existing.rows[0],
      new_data: updatedDept,
    }
  );

  return updatedDept;
}

async function updateDepartmentStatus(auth, departmentId, isActive) {
  const existing = await platformDepartmentsRepository.findDepartmentById(departmentId);
  if (!existing.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }

  const activeBool = Boolean(isActive);
  const result = await platformDepartmentsRepository.updateDepartmentStatus(departmentId, activeBool);
  const updatedDept = result.rows[0];

  await audit(
    { auth },
    activeBool ? 'PLATFORM_DEPARTMENT_ACTIVATED' : 'PLATFORM_DEPARTMENT_DEACTIVATED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT',
    departmentId,
    {
      department_name: updatedDept.department_name,
      department_code: updatedDept.department_code,
      is_active: activeBool,
    }
  );

  return updatedDept;
}

module.exports = {
  getAllDepartments,
  getDepartmentById,
  createDepartment,
  updateDepartment,
  updateDepartmentStatus,
};
