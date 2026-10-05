/**
 * src/modules/platform/ticket-categories/ticketCategories.repository.js
 *
 * Repository for platform ticket categories and sub-categories
 * in the Master Database (Unified_CRM).
 */

const masterDb = require('../../../infrastructure/masterDb');

/**
 * Lists categories matching the provided filter parameters.
 * Joins department and parent category details.
 */
async function findAllCategories({
  departmentId,
  includeInactive = false,
  search,
  parentOnly = false,
} = {}) {
  const values = [];
  const whereClauses = [];
  let paramIndex = 1;

  if (departmentId) {
    whereClauses.push(`c.department_id = $${paramIndex}`);
    values.push(departmentId);
    paramIndex++;
  }

  if (!includeInactive) {
    whereClauses.push(`c.is_active = true`);
    // If a subcategory's parent is inactive, hide it as well in active-only mode
    whereClauses.push(`(c.parent_category_id IS NULL OR p.is_active = true)`);
  }

  if (parentOnly) {
    whereClauses.push(`c.parent_category_id IS NULL`);
  }

  if (search && search.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    whereClauses.push(
      `(LOWER(c.category_name) LIKE $${paramIndex} OR LOWER(c.category_code) LIKE $${paramIndex} OR LOWER(COALESCE(c.description, '')) LIKE $${paramIndex} OR LOWER(d.department_name) LIKE $${paramIndex})`
    );
    values.push(q);
    paramIndex++;
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const query = `
    SELECT
      c.category_id,
      c.department_id,
      c.parent_category_id,
      c.category_name,
      c.category_code,
      c.description,
      c.default_priority,
      c.is_active,
      c.sort_order,
      c.created_at,
      c.updated_at,
      d.department_name,
      d.department_code,
      p.category_name AS parent_category_name,
      p.category_code AS parent_category_code,
      (
        SELECT COUNT(*)::int
        FROM platform_ticket_categories sub
        WHERE sub.parent_category_id = c.category_id
      ) AS sub_category_count
    FROM platform_ticket_categories c
    INNER JOIN platform_departments d ON d.department_id = c.department_id
    LEFT JOIN platform_ticket_categories p ON p.category_id = c.parent_category_id
    ${whereSql}
    ORDER BY
      d.department_name ASC,
      COALESCE(p.sort_order, c.sort_order) ASC,
      COALESCE(p.category_name, c.category_name) ASC,
      CASE WHEN c.parent_category_id IS NULL THEN 0 ELSE 1 END ASC,
      c.sort_order ASC,
      c.category_name ASC
  `;

  return masterDb.query(query, values);
}

/**
 * Finds a single category by its ID with department and parent info.
 */
async function findCategoryById(categoryId) {
  return masterDb.query(
    `
    SELECT
      c.category_id,
      c.department_id,
      c.parent_category_id,
      c.category_name,
      c.category_code,
      c.description,
      c.default_priority,
      c.is_active,
      c.sort_order,
      c.created_at,
      c.updated_at,
      d.department_name,
      d.department_code,
      d.is_active AS department_is_active,
      p.category_name AS parent_category_name,
      p.category_code AS parent_category_code,
      p.is_active AS parent_is_active,
      (
        SELECT COUNT(*)::int
        FROM platform_ticket_categories sub
        WHERE sub.parent_category_id = c.category_id
      ) AS sub_category_count
    FROM platform_ticket_categories c
    INNER JOIN platform_departments d ON d.department_id = c.department_id
    LEFT JOIN platform_ticket_categories p ON p.category_id = c.parent_category_id
    WHERE c.category_id = $1
    `,
    [categoryId]
  );
}

/**
 * Finds a category by department ID and code (case-insensitive).
 */
async function findCategoryByCode(departmentId, categoryCode) {
  return masterDb.query(
    `
    SELECT
      category_id,
      department_id,
      parent_category_id,
      category_name,
      category_code,
      is_active
    FROM platform_ticket_categories
    WHERE department_id = $1 AND LOWER(category_code) = LOWER($2)
    `,
    [departmentId, categoryCode]
  );
}

/**
 * Finds parent-level categories for a department (parent_category_id IS NULL).
 */
async function findParentCategoriesByDepartment(departmentId, includeInactive = false) {
  let query = `
    SELECT
      category_id,
      department_id,
      category_name,
      category_code,
      default_priority,
      is_active,
      sort_order
    FROM platform_ticket_categories
    WHERE department_id = $1 AND parent_category_id IS NULL
  `;

  if (!includeInactive) {
    query += ` AND is_active = true`;
  }

  query += ` ORDER BY sort_order ASC, category_name ASC`;

  return masterDb.query(query, [departmentId]);
}

/**
 * Creates a new category or sub-category.
 */
async function createCategory({
  department_id,
  parent_category_id = null,
  category_name,
  category_code,
  description = null,
  default_priority = 'medium',
  is_active = true,
  sort_order = 0,
}) {
  return masterDb.query(
    `
    INSERT INTO platform_ticket_categories (
      department_id,
      parent_category_id,
      category_name,
      category_code,
      description,
      default_priority,
      is_active,
      sort_order
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING
      category_id,
      department_id,
      parent_category_id,
      category_name,
      category_code,
      description,
      default_priority,
      is_active,
      sort_order,
      created_at,
      updated_at
    `,
    [
      department_id,
      parent_category_id,
      category_name,
      category_code,
      description,
      default_priority,
      is_active,
      sort_order,
    ]
  );
}

/**
 * Updates an existing category by ID.
 */
async function updateCategory(categoryId, updateData) {
  const allowedKeys = [
    'department_id',
    'parent_category_id',
    'category_name',
    'category_code',
    'description',
    'default_priority',
    'is_active',
    'sort_order',
  ];

  const setClauses = [];
  const values = [categoryId];
  let paramIndex = 2;

  for (const key of allowedKeys) {
    if (updateData[key] !== undefined) {
      setClauses.push(`${key} = $${paramIndex}`);
      values.push(updateData[key]);
      paramIndex++;
    }
  }

  if (setClauses.length === 0) {
    return findCategoryById(categoryId);
  }

  const query = `
    UPDATE platform_ticket_categories
    SET ${setClauses.join(', ')}
    WHERE category_id = $1
    RETURNING
      category_id,
      department_id,
      parent_category_id,
      category_name,
      category_code,
      description,
      default_priority,
      is_active,
      sort_order,
      created_at,
      updated_at
  `;

  return masterDb.query(query, values);
}

/**
 * Updates the active/inactive status of a category.
 */
async function updateCategoryStatus(categoryId, isActive) {
  return masterDb.query(
    `
    UPDATE platform_ticket_categories
    SET is_active = $2
    WHERE category_id = $1
    RETURNING
      category_id,
      department_id,
      parent_category_id,
      category_name,
      category_code,
      description,
      default_priority,
      is_active,
      sort_order,
      created_at,
      updated_at
    `,
    [categoryId, isActive]
  );
}

/**
 * Deactivates all child categories under a parent category.
 */
async function deactivateChildCategories(parentCategoryId) {
  return masterDb.query(
    `
    UPDATE platform_ticket_categories
    SET is_active = false
    WHERE parent_category_id = $1 AND is_active = true
    RETURNING category_id, category_name
    `,
    [parentCategoryId]
  );
}

/**
 * Counts children under a category.
 */
async function countChildren(categoryId) {
  const result = await masterDb.query(
    `
    SELECT COUNT(*)::int AS count
    FROM platform_ticket_categories
    WHERE parent_category_id = $1
    `,
    [categoryId]
  );
  return result.rows[0]?.count || 0;
}

/**
 * Deletes a category if it has no child categories.
 */
async function deleteCategory(categoryId) {
  return masterDb.query(
    `
    DELETE FROM platform_ticket_categories
    WHERE category_id = $1
    RETURNING category_id, category_name, category_code, department_id
    `,
    [categoryId]
  );
}

module.exports = {
  findAllCategories,
  findCategoryById,
  findCategoryByCode,
  findParentCategoriesByDepartment,
  createCategory,
  updateCategory,
  updateCategoryStatus,
  deactivateChildCategories,
  countChildren,
  deleteCategory,
};
