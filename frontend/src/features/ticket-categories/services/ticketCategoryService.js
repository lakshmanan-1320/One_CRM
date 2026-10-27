/**
 * frontend/src/features/ticket-categories/services/ticketCategoryService.js
 *
 * API client service for Platform Ticket Categories & Sub-Categories (Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Fetches ticket categories with optional filtering.
 *
 * @param {Object} params - Query params (e.g. { departmentId, includeInactive: true, search })
 * @returns {Promise<Array>} List of categories
 */
export async function getCategories(params = { includeInactive: true }) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.TICKET_CATEGORIES, { params });
  const payload = response.data;
  if (payload && payload.pagination) {
    return {
      categories: Array.isArray(payload.data) ? payload.data : Array.isArray(payload.categories) ? payload.categories : [],
      pagination: payload.pagination,
      stats: payload.stats || null,
      total: payload.total || payload.pagination.total,
    };
  }
  return response.data?.data || response.data;
}

/**
 * Fetches a single category by UUID.
 *
 * @param {string} categoryId
 * @returns {Promise<Object>}
 */
export async function getCategoryById(categoryId) {
  const response = await axiosClient.get(`${ENDPOINTS.PLATFORM.TICKET_CATEGORIES}/${categoryId}`);
  return response.data?.data || response.data;
}

/**
 * Fetches active parent categories for a department (for sub-category parent selection).
 *
 * @param {string} departmentId
 * @param {Object} params - Query params
 * @returns {Promise<Array>}
 */
export async function getParentCategories(departmentId, params = {}) {
  const response = await axiosClient.get(
    ENDPOINTS.PLATFORM.TICKET_CATEGORY_PARENTS(departmentId),
    { params }
  );
  return response.data?.data || response.data;
}

/**
 * Creates a new category or sub-category.
 *
 * @param {Object} payload - { department_id, parent_category_id, category_name, category_code, description, default_priority, is_active, sort_order }
 * @returns {Promise<Object>}
 */
export async function createCategory(payload) {
  const response = await axiosClient.post(ENDPOINTS.PLATFORM.TICKET_CATEGORIES, payload);
  return response.data?.data || response.data;
}

/**
 * Updates an existing category or sub-category.
 *
 * @param {string} categoryId
 * @param {Object} payload
 * @returns {Promise<Object>}
 */
export async function updateCategory(categoryId, payload) {
  const response = await axiosClient.put(
    `${ENDPOINTS.PLATFORM.TICKET_CATEGORIES}/${categoryId}`,
    payload
  );
  return response.data?.data || response.data;
}

/**
 * Toggles active/inactive status of a category.
 *
 * @param {string} categoryId
 * @param {boolean} isActive
 * @returns {Promise<Object>}
 */
export async function updateCategoryStatus(categoryId, isActive) {
  const response = await axiosClient.patch(
    ENDPOINTS.PLATFORM.TICKET_CATEGORY_STATUS(categoryId),
    { is_active: isActive }
  );
  return response.data?.data || response.data;
}

/**
 * Deletes a category (allowed only if no sub-categories exist).
 *
 * @param {string} categoryId
 * @returns {Promise<Object>}
 */
export async function deleteCategory(categoryId) {
  const response = await axiosClient.delete(
    `${ENDPOINTS.PLATFORM.TICKET_CATEGORIES}/${categoryId}`
  );
  return response.data?.data || response.data;
}

export const ticketCategoryService = {
  getCategories,
  getCategoryById,
  getParentCategories,
  createCategory,
  updateCategory,
  updateCategoryStatus,
  deleteCategory,
};

export default ticketCategoryService;
