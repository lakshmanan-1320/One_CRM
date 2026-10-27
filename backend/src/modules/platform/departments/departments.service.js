/**
 * src/modules/platform/departments/departments.service.js
 *
 * Business logic service for platform department management.
 */

const ApiError = require('../../../common/errors/ApiError');
const departmentsRepository = require('./departments.repository');
const masterDb = require('../../../infrastructure/masterDb');
const { audit } = require('../../../common/services/audit.service');

function normalizeCode(code) {
  if (!code || typeof code !== 'string') return '';
  return code.trim().toLowerCase();
}

async function getAllDepartments(options = false) {
  const result = await departmentsRepository.findAllDepartments(options);
  const isPaginated = typeof options === 'object' && options !== null && (options.page !== undefined || options.limit !== undefined || options.search !== undefined);
  if (isPaginated) {
    return {
      departments: result.rows,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
      stats: result.stats,
    };
  }
  return result.rows;
}

async function getDepartmentById(departmentId) {
  const result = await departmentsRepository.findDepartmentById(departmentId);
  if (!result.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }
  return result.rows[0];
}

/** Support hours must exist and be active (null = use the default calendar). */
async function assertBusinessHours(businessHoursId) {
  if (!businessHoursId) return;
  const res = await masterDb.query(
    'SELECT is_active FROM platform_business_hours WHERE business_hours_id = $1',
    [businessHoursId]
  );
  if (!res.rowCount) throw ApiError.badRequest('Selected support hours do not exist.', 'BUSINESS_HOURS_NOT_FOUND');
  if (!res.rows[0].is_active) throw ApiError.badRequest('Selected support hours are inactive.', 'BUSINESS_HOURS_INACTIVE');
}

async function createDepartment(auth, {
  department_name,
  department_code,
  description,
  is_active = true,
  business_hours_id = null,
  handover_policy = 'NONE',
  handover_grace_minutes = 15,
}) {
  const cleanName = (department_name || '').trim();
  const cleanCode = normalizeCode(department_code);

  if (!cleanName) {
    throw ApiError.badRequest('Department name is required', 'VALIDATION_ERROR');
  }
  if (!cleanCode) {
    throw ApiError.badRequest('Department code is required', 'VALIDATION_ERROR');
  }

  // Check code uniqueness
  const existing = await departmentsRepository.findDepartmentByCode(cleanCode);
  if (existing.rowCount > 0) {
    throw ApiError.conflict(
      `Department code "${cleanCode}" is already in use`,
      'DUPLICATE_DEPARTMENT_CODE'
    );
  }

  await assertBusinessHours(business_hours_id);

  const result = await departmentsRepository.createDepartment({
    department_name: cleanName,
    department_code: cleanCode,
    description: description ? description.trim() : null,
    is_active: is_active !== false,
    business_hours_id: business_hours_id || null,
    handover_policy,
    handover_grace_minutes,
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
  const existing = await departmentsRepository.findDepartmentById(departmentId);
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

    // Disallow changing code after creation to protect referencing configurations
    if (cleanCode !== existing.rows[0].department_code) {
      throw ApiError.badRequest(
        'Department code is a permanent system identifier and cannot be modified after creation.',
        'DEPARTMENT_CODE_IMMUTABLE'
      );
    }
  }

  if (payload.description !== undefined) {
    updateData.description = payload.description ? payload.description.trim() : null;
  }

  if (payload.is_active !== undefined) {
    updateData.is_active = Boolean(payload.is_active);
  }

  if (payload.business_hours_id !== undefined) {
    await assertBusinessHours(payload.business_hours_id);
    updateData.business_hours_id = payload.business_hours_id || null;
  }
  if (payload.handover_policy !== undefined) updateData.handover_policy = payload.handover_policy;
  if (payload.handover_grace_minutes !== undefined) updateData.handover_grace_minutes = payload.handover_grace_minutes;

  const result = await departmentsRepository.updateDepartment(departmentId, updateData);
  const updatedDept = result.rows[0];

  // Audit logging
  await audit(
    { auth },
    'PLATFORM_DEPARTMENT_UPDATED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT',
    departmentId,
    {
      old_values: {
        department_name: existing.rows[0].department_name,
        department_code: existing.rows[0].department_code,
        is_active: existing.rows[0].is_active,
        business_hours_id: existing.rows[0].business_hours_id,
        handover_policy: existing.rows[0].handover_policy,
        handover_grace_minutes: existing.rows[0].handover_grace_minutes,
      },
      new_values: updateData,
    }
  );

  return updatedDept;
}

async function updateDepartmentStatus(auth, departmentId, isActive) {
  const existing = await departmentsRepository.findDepartmentById(departmentId);
  if (!existing.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }

  const result = await departmentsRepository.updateDepartmentStatus(departmentId, isActive);
  const updatedDept = result.rows[0];

  // Audit logging
  await audit(
    { auth },
    'PLATFORM_DEPARTMENT_STATUS_CHANGED',
    'PLATFORM_DEPARTMENTS',
    'DEPARTMENT',
    departmentId,
    {
      previous_status: existing.rows[0].is_active,
      new_status: isActive,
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
