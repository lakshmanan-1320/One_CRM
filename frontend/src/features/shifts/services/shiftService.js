/**
 * frontend/src/features/shifts/services/shiftService.js
 *
 * API service for Dynamic Shift Management (Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Fetches platform shifts from Master DB.
 *
 * @param {Object} params - { includeInactive: boolean, search: string }
 * @returns {Promise<Array>} List of shift records
 */
export async function getShifts(params = { includeInactive: true }) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.SHIFTS, { params });
  return response.data?.data || response.data;
}

/**
 * Fetches a single shift by UUID.
 *
 * @param {string} shiftId
 * @returns {Promise<Object>}
 */
export async function getShiftById(shiftId) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.SHIFT_DETAIL(shiftId));
  return response.data?.data || response.data;
}

/**
 * Creates a new dynamic shift.
 *
 * @param {Object} payload - { shift_name, shift_code, start_time, end_time, timezone, working_days, is_active }
 * @returns {Promise<Object>}
 */
export async function createShift(payload) {
  const response = await axiosClient.post(ENDPOINTS.PLATFORM.SHIFTS, payload);
  return response.data?.data || response.data;
}

/**
 * Updates an existing shift.
 *
 * @param {string} shiftId
 * @param {Object} payload
 * @returns {Promise<Object>}
 */
export async function updateShift(shiftId, payload) {
  const response = await axiosClient.put(ENDPOINTS.PLATFORM.SHIFT_DETAIL(shiftId), payload);
  return response.data?.data || response.data;
}

/**
 * Toggles active/inactive status of a shift.
 *
 * @param {string} shiftId
 * @param {boolean} isActive
 * @returns {Promise<Object>}
 */
export async function updateShiftStatus(shiftId, isActive) {
  const response = await axiosClient.patch(ENDPOINTS.PLATFORM.SHIFT_STATUS(shiftId), {
    is_active: isActive,
  });
  return response.data?.data || response.data;
}

/**
 * Deletes a shift (will fail if historical assignments exist).
 *
 * @param {string} shiftId
 * @returns {Promise<Object>}
 */
export async function deleteShift(shiftId) {
  const response = await axiosClient.delete(ENDPOINTS.PLATFORM.SHIFT_DETAIL(shiftId));
  return response.data?.data || response.data;
}

/**
 * Checks duty status for a given user.
 *
 * @param {string} userId
 * @param {Date|string} [date]
 * @returns {Promise<Object>}
 */
export async function getUserDutyStatus(userId, date) {
  const params = date ? { date: typeof date === 'string' ? date : date.toISOString() } : {};
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.SHIFT_USER_DUTY_STATUS(userId), {
    params,
  });
  return response.data?.data || response.data;
}

/**
 * Gets all on-duty users.
 *
 * @param {Object} [params] - { departmentId, shiftId, date }
 * @returns {Promise<Array>}
 */
export async function getOnDutyUsers(params = {}) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.SHIFT_ON_DUTY_USERS, { params });
  return response.data?.data || response.data;
}

export const shiftService = {
  getShifts,
  getShiftById,
  createShift,
  updateShift,
  updateShiftStatus,
  deleteShift,
  getUserDutyStatus,
  getOnDutyUsers,
};

export default shiftService;
