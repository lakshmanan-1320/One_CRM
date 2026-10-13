/**
 * frontend/src/features/sla/services/slaService.js
 *
 * API client service for Dynamic Platform SLA Policies (Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Fetches all dynamic SLA policies (urgent, high, medium, low).
 *
 * @returns {Promise<Array<object>>}
 */
export async function getPolicies() {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.SLA_POLICIES);
  return response.data?.data || response.data;
}

/**
 * Fetches a single SLA policy by priority.
 *
 * @param {string} priority
 * @returns {Promise<object>}
 */
export async function getPolicyByPriority(priority) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.SLA_POLICY_DETAIL(priority));
  return response.data?.data || response.data;
}

/**
 * Updates SLA policy timings for a given priority dynamically.
 *
 * @param {string} priority
 * @param {object} payload - { first_response_time_minutes, resolution_time_minutes, manager_grace_time_minutes, use_business_hours, is_active }
 * @returns {Promise<object>}
 */
export async function updatePolicy(priority, payload) {
  const response = await axiosClient.put(ENDPOINTS.PLATFORM.SLA_POLICY_DETAIL(priority), payload);
  return response.data?.data || response.data;
}

/**
 * Resets all SLA policies back to default enterprise values.
 *
 * @returns {Promise<Array<object>>}
 */
export async function resetDefaults() {
  const response = await axiosClient.post(ENDPOINTS.PLATFORM.SLA_RESET_DEFAULTS);
  return response.data?.data || response.data;
}

export const slaService = {
  getPolicies,
  getPolicyByPriority,
  updatePolicy,
  resetDefaults,
};

export default slaService;
