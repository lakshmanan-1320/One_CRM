/**
 * frontend/src/features/hierarchy/services/hierarchyService.js
 *
 * API Service for Organization Hierarchy & Reporting Tree.
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Fetches the entire nested organization hierarchy tree.
 *
 * @returns {Promise<Array>} List of root tree nodes
 */
export async function getHierarchyTree() {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.HIERARCHY);
  return response.data?.data || [];
}

/**
 * Fetches the upward escalation chain for a user.
 *
 * @param {string} userId
 * @returns {Promise<Array>}
 */
export async function getEscalationChain(userId) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.HIERARCHY_CHAIN(userId));
  return response.data?.data || [];
}

/**
 * Fetches all subordinate IDs for a manager.
 *
 * @param {string} userId
 * @returns {Promise<Array<string>>}
 */
export async function getSubordinates(userId) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.HIERARCHY_SUBORDINATES(userId));
  return response.data?.data || [];
}

/**
 * Quick action to update a user's reporting manager.
 *
 * @param {string} userId
 * @param {string|null} reportsToId
 * @returns {Promise<Object>}
 */
export async function updateUserReportsTo(userId, reportsToId) {
  const response = await axiosClient.patch(
    ENDPOINTS.PLATFORM.HIERARCHY_UPDATE_REPORTS_TO(userId),
    { reports_to_id: reportsToId || null }
  );
  return response.data?.data || response.data;
}

/**
 * Fetches platform users list using centralized endpoint registry.
 *
 * @returns {Promise<Array>}
 */
export async function getPlatformUsers() {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.USERS);
  return response.data?.data || [];
}

/**
 * Fetches platform departments list using centralized endpoint registry.
 *
 * @param {boolean} includeInactive
 * @returns {Promise<Array>}
 */
export async function getPlatformDepartments(includeInactive = false) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.DEPARTMENTS, {
    params: { includeInactive },
  });
  return response.data?.data || [];
}

export default {
  getHierarchyTree,
  getEscalationChain,
  getSubordinates,
  updateUserReportsTo,
  getPlatformUsers,
  getPlatformDepartments,
};
