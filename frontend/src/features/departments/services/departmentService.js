/**
 * frontend/src/features/departments/services/departmentService.js
 *
 * API service for Platform Department Management (Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Fetches platform departments from Master DB.
 *
 * @param {Object} params - Query params (e.g. { includeInactive: true })
 * @returns {Promise<Array>} List of department records
 */
export async function getDepartments(params = { includeInactive: true }) {
  const queryParams = typeof params === 'boolean' ? { includeInactive: params } : params;
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.DEPARTMENTS, { params: queryParams });
  return response.data;
}

/**
 * Fetches a single department by its UUID.
 *
 * @param {string} departmentId
 * @returns {Promise<Object>}
 */
export async function getDepartmentById(departmentId) {
  const response = await axiosClient.get(`${ENDPOINTS.PLATFORM.DEPARTMENTS}/${departmentId}`);
  return response.data?.data || response.data;
}

/**
 * Creates a new platform department.
 *
 * @param {Object} payload - { department_name, department_code, description, is_active }
 * @returns {Promise<Object>}
 */
export async function createDepartment(payload) {
  const response = await axiosClient.post(ENDPOINTS.PLATFORM.DEPARTMENTS, payload);
  return response.data?.data || response.data;
}

/**
 * Updates an existing platform department.
 *
 * @param {string} departmentId
 * @param {Object} payload - { department_name, department_code, description, is_active }
 * @returns {Promise<Object>}
 */
export async function updateDepartment(departmentId, payload) {
  const response = await axiosClient.put(`${ENDPOINTS.PLATFORM.DEPARTMENTS}/${departmentId}`, payload);
  return response.data?.data || response.data;
}

/**
 * Updates the active/inactive status of a platform department.
 *
 * @param {string} departmentId
 * @param {boolean} isActive
 * @returns {Promise<Object>}
 */
export async function updateDepartmentStatus(departmentId, isActive) {
  const response = await axiosClient.patch(
    `${ENDPOINTS.PLATFORM.DEPARTMENTS}/${departmentId}/status`,
    { is_active: isActive }
  );
  return response.data?.data || response.data;
}

export const departmentService = {
  getDepartments,
  getDepartmentById,
  createDepartment,
  updateDepartment,
  updateDepartmentStatus,
};

export default departmentService;
