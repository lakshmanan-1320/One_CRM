/**
 * src/modules/platform/ticket-categories/ticketCategories.service.js
 *
 * Business logic service for platform ticket categories and sub-categories.
 */

const ApiError = require('../../../common/errors/ApiError');
const ticketCategoriesRepository = require('./ticketCategories.repository');
const departmentsRepository = require('../departments/departments.repository');
const { audit } = require('../../../common/services/audit.service');

function normalizeCode(code) {
  if (!code || typeof code !== 'string') return '';
  return code.trim().toLowerCase();
}

/**
 * Lists categories matching the specified filter criteria.
 */
async function getAllCategories(filters = {}) {
  const { page, limit } = filters;
  let safePage;
  let safeLimit;
  let offset;

  if (page || limit) {
    safePage = Math.max(1, parseInt(page, 10) || 1);
    safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    offset = (safePage - 1) * safeLimit;
  }

  const result = await ticketCategoriesRepository.findAllCategories({
    ...filters,
    limit: safeLimit,
    offset,
  });

  if (safePage || safeLimit) {
    return {
      rows: result.rows || [],
      total: result.total || 0,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil((result.total || 0) / safeLimit) || 1,
      stats: result.stats || null,
    };
  }

  return result.rows || [];
}

/**
 * Retrieves a single category by ID.
 */
async function getCategoryById(categoryId) {
  const result = await ticketCategoriesRepository.findCategoryById(categoryId);
  if (!result.rowCount) {
    throw ApiError.notFound('Ticket category not found', 'CATEGORY_NOT_FOUND');
  }
  return result.rows[0];
}

/**
 * Retrieves active parent-level categories for a department (used in dropdowns).
 */
async function getParentCategories(departmentId, includeInactive = false) {
  const deptResult = await departmentsRepository.findDepartmentById(departmentId);
  if (!deptResult.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }
  const result = await ticketCategoriesRepository.findParentCategoriesByDepartment(
    departmentId,
    includeInactive
  );
  return result.rows;
}

/**
 * Creates a new category or sub-category.
 */
async function createCategory(auth, payload) {
  const {
    department_id,
    parent_category_id = null,
    category_name,
    category_code,
    description = null,
    default_priority = 'medium',
    is_active = true,
    sort_order = 0,
  } = payload;

  const cleanName = (category_name || '').trim();
  const cleanCode = normalizeCode(category_code);

  if (!cleanName) {
    throw ApiError.badRequest('Category name is required', 'VALIDATION_ERROR');
  }
  if (!cleanCode) {
    throw ApiError.badRequest('Category code is required', 'VALIDATION_ERROR');
  }

  // 1. Department Validation
  const deptResult = await departmentsRepository.findDepartmentById(department_id);
  if (!deptResult.rowCount) {
    throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
  }
  const department = deptResult.rows[0];
  if (!department.is_active) {
    throw ApiError.badRequest(
      `Cannot create category in inactive department "${department.department_name}"`,
      'INACTIVE_DEPARTMENT'
    );
  }

  // 2. Parent Category Validation (if creating a sub-category)
  if (parent_category_id) {
    const parentResult = await ticketCategoriesRepository.findCategoryById(parent_category_id);
    if (!parentResult.rowCount) {
      throw ApiError.notFound('Parent category not found', 'PARENT_NOT_FOUND');
    }
    const parent = parentResult.rows[0];

    // Must belong to the same department
    if (parent.department_id !== department_id) {
      throw ApiError.badRequest(
        'Sub-category must belong to the same department as its parent category',
        'DEPARTMENT_MISMATCH'
      );
    }

    // Parent must be active
    if (!parent.is_active) {
      throw ApiError.badRequest(
        `Parent category "${parent.category_name}" is inactive. Cannot create a sub-category under an inactive parent.`,
        'INACTIVE_PARENT_CATEGORY'
      );
    }

    // Parent itself cannot be a sub-category (Strict 2-level hierarchy)
    if (parent.parent_category_id) {
      throw ApiError.badRequest(
        'Nested sub-categories beyond two levels are not allowed. A sub-category cannot have its own sub-categories.',
        'MAX_DEPTH_EXCEEDED'
      );
    }
  }

  // 3. Duplicate code protection within the department
  const existingCode = await ticketCategoriesRepository.findCategoryByCode(department_id, cleanCode);
  if (existingCode.rowCount > 0) {
    throw ApiError.conflict(
      `Category code "${cleanCode}" is already in use in department "${department.department_name}"`,
      'DUPLICATE_CATEGORY_CODE'
    );
  }

  const result = await ticketCategoriesRepository.createCategory({
    department_id,
    parent_category_id: parent_category_id || null,
    category_name: cleanName,
    category_code: cleanCode,
    description: description ? description.trim() : null,
    default_priority,
    is_active: is_active !== false,
    sort_order: Number.isInteger(sort_order) ? sort_order : 0,
  });

  const createdCategory = result.rows[0];

  // Audit logging
  await audit(
    { auth },
    'PLATFORM_TICKET_CATEGORY_CREATED',
    'PLATFORM_TICKET_CATEGORIES',
    'TICKET_CATEGORY',
    createdCategory.category_id,
    {
      category_name: createdCategory.category_name,
      category_code: createdCategory.category_code,
      department_id: createdCategory.department_id,
      parent_category_id: createdCategory.parent_category_id,
      default_priority: createdCategory.default_priority,
      is_active: createdCategory.is_active,
    }
  );

  // Return with enriched department details
  return getCategoryById(createdCategory.category_id);
}

/**
 * Updates an existing category or sub-category.
 */
async function updateCategory(auth, categoryId, payload) {
  const existingResult = await ticketCategoriesRepository.findCategoryById(categoryId);
  if (!existingResult.rowCount) {
    throw ApiError.notFound('Ticket category not found', 'CATEGORY_NOT_FOUND');
  }
  const existing = existingResult.rows[0];

  const updateData = {};
  const targetDepartmentId = payload.department_id || existing.department_id;

  // 1. If changing department
  if (payload.department_id && payload.department_id !== existing.department_id) {
    const deptResult = await departmentsRepository.findDepartmentById(payload.department_id);
    if (!deptResult.rowCount) {
      throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');
    }
    if (!deptResult.rows[0].is_active) {
      throw ApiError.badRequest('Target department is inactive', 'INACTIVE_DEPARTMENT');
    }

    // If this category has subcategories, moving it to another department requires moving them or forbidding
    const childCount = await ticketCategoriesRepository.countChildren(categoryId);
    if (childCount > 0) {
      throw ApiError.badRequest(
        'Cannot move a parent category with existing sub-categories to another department.',
        'HAS_CHILDREN'
      );
    }

    updateData.department_id = payload.department_id;
  }

  // 2. Parent validation
  if (payload.parent_category_id !== undefined) {
    const newParentId = payload.parent_category_id;

    if (newParentId) {
      // Cannot set self as parent
      if (newParentId === categoryId) {
        throw ApiError.badRequest('A category cannot be its own parent', 'SELF_PARENT');
      }

      // If category has existing children, it cannot become a child
      const childCount = await ticketCategoriesRepository.countChildren(categoryId);
      if (childCount > 0) {
        throw ApiError.badRequest(
          'A category that already has sub-categories cannot be converted into a sub-category',
          'CANNOT_CONVERT_PARENT'
        );
      }

      const parentResult = await ticketCategoriesRepository.findCategoryById(newParentId);
      if (!parentResult.rowCount) {
        throw ApiError.notFound('Parent category not found', 'PARENT_NOT_FOUND');
      }
      const parent = parentResult.rows[0];

      if (parent.department_id !== targetDepartmentId) {
        throw ApiError.badRequest(
          'Sub-category must belong to the same department as parent category',
          'DEPARTMENT_MISMATCH'
        );
      }

      if (parent.parent_category_id) {
        throw ApiError.badRequest(
          'Nested sub-categories beyond two levels are not allowed',
          'MAX_DEPTH_EXCEEDED'
        );
      }

      if (!parent.is_active) {
        throw ApiError.badRequest(
          'Cannot assign an inactive parent category',
          'INACTIVE_PARENT_CATEGORY'
        );
      }

      updateData.parent_category_id = newParentId;
    } else {
      // Clearing parent (making it a top-level category)
      updateData.parent_category_id = null;
    }
  }

  // 3. Name update
  if (payload.category_name !== undefined) {
    const cleanName = payload.category_name.trim();
    if (!cleanName) {
      throw ApiError.badRequest('Category name cannot be empty', 'VALIDATION_ERROR');
    }
    updateData.category_name = cleanName;
  }

  // 4. Code update & uniqueness
  if (payload.category_code !== undefined) {
    const cleanCode = normalizeCode(payload.category_code);
    if (!cleanCode) {
      throw ApiError.badRequest('Category code cannot be empty', 'VALIDATION_ERROR');
    }

    if (cleanCode !== existing.category_code || targetDepartmentId !== existing.department_id) {
      const codeCheck = await ticketCategoriesRepository.findCategoryByCode(
        targetDepartmentId,
        cleanCode
      );
      if (codeCheck.rowCount > 0 && codeCheck.rows[0].category_id !== categoryId) {
        throw ApiError.conflict(
          `Category code "${cleanCode}" is already in use in this department`,
          'DUPLICATE_CATEGORY_CODE'
        );
      }
    }
    updateData.category_code = cleanCode;
  }

  if (payload.description !== undefined) {
    updateData.description = payload.description ? payload.description.trim() : null;
  }

  if (payload.default_priority !== undefined) {
    updateData.default_priority = payload.default_priority;
  }

  if (payload.is_active !== undefined) {
    updateData.is_active = Boolean(payload.is_active);
  }

  if (payload.sort_order !== undefined) {
    updateData.sort_order = Number.isInteger(payload.sort_order) ? payload.sort_order : 0;
  }

  await ticketCategoriesRepository.updateCategory(categoryId, updateData);

  // Audit logging
  await audit(
    { auth },
    'PLATFORM_TICKET_CATEGORY_UPDATED',
    'PLATFORM_TICKET_CATEGORIES',
    'TICKET_CATEGORY',
    categoryId,
    {
      old_values: {
        category_name: existing.category_name,
        category_code: existing.category_code,
        department_id: existing.department_id,
        parent_category_id: existing.parent_category_id,
        default_priority: existing.default_priority,
        is_active: existing.is_active,
      },
      new_values: updateData,
    }
  );

  return getCategoryById(categoryId);
}

/**
 * Toggles or sets the active/inactive status of a category.
 * If deactivating a parent category, cascade deactivates its child subcategories.
 * If activating a sub-category, ensures its parent category is active.
 */
async function updateCategoryStatus(auth, categoryId, isActive) {
  const existingResult = await ticketCategoriesRepository.findCategoryById(categoryId);
  if (!existingResult.rowCount) {
    throw ApiError.notFound('Ticket category not found', 'CATEGORY_NOT_FOUND');
  }
  const existing = existingResult.rows[0];

  // If activating a sub-category, verify parent is active
  if (isActive && existing.parent_category_id) {
    const parentResult = await ticketCategoriesRepository.findCategoryById(
      existing.parent_category_id
    );
    if (parentResult.rowCount && !parentResult.rows[0].is_active) {
      throw ApiError.badRequest(
        `Cannot activate sub-category "${existing.category_name}" because parent category "${parentResult.rows[0].category_name}" is currently inactive. Please activate the parent category first.`,
        'PARENT_INACTIVE'
      );
    }
  }

  await ticketCategoriesRepository.updateCategoryStatus(categoryId, isActive);

  // If deactivating a parent category, also cascade-deactivate child subcategories
  let deactivatedChildrenCount = 0;
  if (!isActive && !existing.parent_category_id) {
    const deactivatedResult = await ticketCategoriesRepository.deactivateChildCategories(categoryId);
    deactivatedChildrenCount = deactivatedResult.rowCount;
  }

  // Audit logging
  await audit(
    { auth },
    'PLATFORM_TICKET_CATEGORY_STATUS_CHANGED',
    'PLATFORM_TICKET_CATEGORIES',
    'TICKET_CATEGORY',
    categoryId,
    {
      category_name: existing.category_name,
      previous_status: existing.is_active,
      new_status: isActive,
      deactivated_children_count: deactivatedChildrenCount,
    }
  );

  return {
    category: await getCategoryById(categoryId),
    deactivated_children_count: deactivatedChildrenCount,
  };
}

/**
 * Deletes a category if it has no children.
 */
async function deleteCategory(auth, categoryId) {
  const existingResult = await ticketCategoriesRepository.findCategoryById(categoryId);
  if (!existingResult.rowCount) {
    throw ApiError.notFound('Ticket category not found', 'CATEGORY_NOT_FOUND');
  }
  const existing = existingResult.rows[0];

  const childCount = await ticketCategoriesRepository.countChildren(categoryId);
  if (childCount > 0) {
    throw ApiError.badRequest(
      `Cannot delete category "${existing.category_name}" because it contains ${childCount} sub-categor${
        childCount === 1 ? 'y' : 'ies'
      }. Please delete or reassign them first, or deactivate this category instead.`,
      'HAS_CHILDREN'
    );
  }

  await ticketCategoriesRepository.deleteCategory(categoryId);

  // Audit logging
  await audit(
    { auth },
    'PLATFORM_TICKET_CATEGORY_DELETED',
    'PLATFORM_TICKET_CATEGORIES',
    'TICKET_CATEGORY',
    categoryId,
    {
      category_name: existing.category_name,
      category_code: existing.category_code,
      department_id: existing.department_id,
    }
  );

  return { deleted: true, category_id: categoryId };
}

module.exports = {
  getAllCategories,
  getCategoryById,
  getParentCategories,
  createCategory,
  updateCategory,
  updateCategoryStatus,
  deleteCategory,
};
