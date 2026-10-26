/**
 * frontend/src/features/shifts/services/shiftDistributionService.js
 *
 * API service for distributing a department across shifts, weekly rotation
 * and bulk shift assignment (Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

// Responses are { success, data }; data may legitimately be null (e.g. no rotation).
const unwrap = (response) =>
  response.data && typeof response.data === 'object' && 'data' in response.data ? response.data.data : response.data;

/**
 * Builds the distribution plan without saving anything.
 *
 * @param {Object} payload - { department_id, shift_cycle, manager_shift_id, start_date, replace, rotate, overrides }
 */
export async function previewDistribution(payload) {
  return unwrap(await axiosClient.post(ENDPOINTS.PLATFORM.SHIFT_DISTRIBUTE_PREVIEW, payload));
}

/** Applies the distribution (same payload as preview). */
export async function applyDistribution(payload) {
  return unwrap(await axiosClient.post(ENDPOINTS.PLATFORM.SHIFT_DISTRIBUTE_APPLY, payload));
}

/** The department's weekly rotation, or null. */
export async function getRotation(departmentId) {
  return unwrap(await axiosClient.get(ENDPOINTS.PLATFORM.SHIFT_ROTATION(departmentId)));
}

/** Stops the weekly rotation (current assignments stay). */
export async function stopRotation(departmentId) {
  return unwrap(await axiosClient.delete(ENDPOINTS.PLATFORM.SHIFT_ROTATION(departmentId)));
}

/**
 * Puts several people on one shift.
 *
 * @param {string} shiftId
 * @param {Object} payload - { user_ids, effective_from, effective_to, replace }
 */
export async function bulkAssignShift(shiftId, payload) {
  return unwrap(await axiosClient.post(ENDPOINTS.PLATFORM.SHIFT_MEMBERS_BULK(shiftId), payload));
}
