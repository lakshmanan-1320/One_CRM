/**
 * frontend/src/features/departments/services/departmentMemberService.js
 *
 * API service for Platform Department Members management (Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Fetches all members of a department.
 *
 * @param {string} departmentId
 * @param {Object} params - { includeInactive: boolean }
 * @returns {Promise<Array>} List of department members with user info
 */
export async function getDepartmentMembers(departmentId, params = { includeInactive: true }) {
  const url = ENDPOINTS.PLATFORM.DEPARTMENT_MEMBERS(departmentId);
  const response = await axiosClient.get(url, { params });
  return response.data?.data || response.data;
}

/**
 * Fetches platform users not yet added to this department.
 *
 * @param {string} departmentId
 * @returns {Promise<Array>}
 */
export async function getAvailableUsers(departmentId) {
  const url = ENDPOINTS.PLATFORM.DEPARTMENT_AVAILABLE_USERS(departmentId);
  const response = await axiosClient.get(url);
  return response.data?.data || response.data;
}

/**
 * Adds a platform user to a department.
 *
 * @param {string} departmentId
 * @param {Object} payload - { platform_user_id, is_active, is_eligible_for_assignment, max_workload }
 * @returns {Promise<Object>}
 */
export async function addDepartmentMember(departmentId, payload) {
  const url = ENDPOINTS.PLATFORM.DEPARTMENT_MEMBERS(departmentId);
  const response = await axiosClient.post(url, payload);
  return response.data?.data || response.data;
}

/**
 * Updates member settings (is_eligible_for_assignment, max_workload).
 *
 * @param {string} departmentId
 * @param {string} memberId
 * @param {Object} payload - { is_eligible_for_assignment, max_workload, is_active }
 * @returns {Promise<Object>}
 */
export async function updateDepartmentMember(departmentId, memberId, payload) {
  const url = `${ENDPOINTS.PLATFORM.DEPARTMENT_MEMBERS(departmentId)}/${memberId}`;
  const response = await axiosClient.put(url, payload);
  return response.data?.data || response.data;
}

/**
 * Updates member active/inactive status.
 *
 * @param {string} departmentId
 * @param {string} memberId
 * @param {boolean} isActive
 * @returns {Promise<Object>}
 */
export async function updateDepartmentMemberStatus(departmentId, memberId, isActive) {
  const url = `${ENDPOINTS.PLATFORM.DEPARTMENT_MEMBERS(departmentId)}/${memberId}/status`;
  const response = await axiosClient.patch(url, { is_active: isActive });
  return response.data?.data || response.data;
}

/**
 * Removes a member from a department.
 *
 * @param {string} departmentId
 * @param {string} memberId
 * @returns {Promise<Object>}
 */
export async function removeDepartmentMember(departmentId, memberId) {
  const url = `${ENDPOINTS.PLATFORM.DEPARTMENT_MEMBERS(departmentId)}/${memberId}`;
  const response = await axiosClient.delete(url);
  return response.data?.data || response.data;
}

export const departmentMemberService = {
  getDepartmentMembers,
  getAvailableUsers,
  addDepartmentMember,
  updateDepartmentMember,
  updateDepartmentMemberStatus,
  removeDepartmentMember,
};

export default departmentMemberService;
