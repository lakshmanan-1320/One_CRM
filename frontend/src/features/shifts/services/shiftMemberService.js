/**
 * frontend/src/features/shifts/services/shiftMemberService.js
 *
 * API service for Shift Member Assignment management (Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Fetches all members assigned to a shift.
 *
 * @param {string} shiftId
 * @param {Object} [params] - { includeInactive: boolean }
 * @returns {Promise<Array>} List of shift member records with duty status
 */
export async function getShiftMembers(shiftId, params = { includeInactive: true }) {
  const url = ENDPOINTS.PLATFORM.SHIFT_MEMBERS(shiftId);
  const response = await axiosClient.get(url, { params });
  return response.data?.data || response.data;
}

/**
 * Fetches platform users available to be assigned to this shift.
 *
 * @param {string} shiftId
 * @returns {Promise<Array>}
 */
export async function getAvailableUsers(shiftId) {
  const url = ENDPOINTS.PLATFORM.SHIFT_AVAILABLE_USERS(shiftId);
  const response = await axiosClient.get(url);
  return response.data?.data || response.data;
}

/**
 * Assigns an employee to a shift with effective dates.
 *
 * @param {string} shiftId
 * @param {Object} payload - { platform_user_id, effective_from, effective_to, is_active }
 * @returns {Promise<Object>}
 */
export async function assignShiftMember(shiftId, payload) {
  const url = ENDPOINTS.PLATFORM.SHIFT_MEMBER_ASSIGN(shiftId);
  const response = await axiosClient.post(url, payload);
  return response.data?.data || response.data;
}

/**
 * Updates an employee's shift assignment (dates, status).
 *
 * @param {string} shiftId
 * @param {string} userShiftId
 * @param {Object} payload - { effective_from, effective_to, is_active }
 * @returns {Promise<Object>}
 */
export async function updateShiftMember(shiftId, userShiftId, payload) {
  const url = ENDPOINTS.PLATFORM.SHIFT_MEMBER_DETAIL(shiftId, userShiftId);
  const response = await axiosClient.put(url, payload);
  return response.data?.data || response.data;
}

/**
 * Removes or deactivates an employee's assignment from a shift.
 *
 * @param {string} shiftId
 * @param {string} userShiftId
 * @returns {Promise<Object>}
 */
export async function removeShiftMember(shiftId, userShiftId) {
  const url = ENDPOINTS.PLATFORM.SHIFT_MEMBER_DETAIL(shiftId, userShiftId);
  const response = await axiosClient.delete(url);
  return response.data?.data || response.data;
}

/**
 * Fetches active departments for shift assignment.
 *
 * @returns {Promise<Array>}
 */
export async function getDepartmentsForShift() {
  const url = ENDPOINTS.PLATFORM.SHIFT_DEPARTMENTS;
  const response = await axiosClient.get(url);
  return response.data?.data || response.data;
}

/**
 * Fetches members of a department with their current shift status.
 *
 * @param {string} departmentId
 * @returns {Promise<Array>}
 */
export async function getDepartmentMembersForShift(departmentId) {
  const url = ENDPOINTS.PLATFORM.SHIFT_DEPARTMENT_MEMBERS(departmentId);
  const response = await axiosClient.get(url);
  return response.data?.data || response.data;
}

/**
 * Bulk assigns department members to a shift.
 *
 * @param {string} shiftId
 * @param {Object} payload - { department_id, user_ids, effective_from, effective_to, is_active }
 * @returns {Promise<Object>}
 */
export async function assignDepartmentToShift(shiftId, payload) {
  const url = ENDPOINTS.PLATFORM.SHIFT_ASSIGN_DEPARTMENT(shiftId);
  const response = await axiosClient.post(url, payload);
  return response.data?.data || response.data;
}

/**
 * Fetches organization-wide staff roster with shifts and duty status.
 *
 * @param {Object} [params] - { departmentId, shiftId, search, dutyStatus }
 * @returns {Promise<Array>}
 */
export async function getRoster(params = {}) {
  const url = ENDPOINTS.PLATFORM.SHIFT_ROSTER;
  const response = await axiosClient.get(url, { params });
  return response.data?.data || response.data;
}

export const shiftMemberService = {
  getShiftMembers,
  getAvailableUsers,
  assignShiftMember,
  updateShiftMember,
  removeShiftMember,
  getDepartmentsForShift,
  getDepartmentMembersForShift,
  assignDepartmentToShift,
  getRoster,
};

export default shiftMemberService;
