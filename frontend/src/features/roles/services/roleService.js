/**
 * frontend/src/features/roles/services/roleService.js
 *
 * API service for dynamic platform roles and the L1..Ln role hierarchy.
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

export async function getRoles({ includeInactive = false } = {}) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.ROLES, { params: { includeInactive } });
  return response.data?.data || [];
}

export async function createRole(payload) {
  const response = await axiosClient.post(ENDPOINTS.PLATFORM.ROLES, payload);
  return response.data?.data;
}

export async function updateRole(roleCode, payload) {
  const response = await axiosClient.put(ENDPOINTS.PLATFORM.ROLE_DETAIL(roleCode), payload);
  return response.data?.data;
}

export async function deleteRole(roleCode) {
  const response = await axiosClient.delete(ENDPOINTS.PLATFORM.ROLE_DETAIL(roleCode));
  return response.data?.data;
}

/** Dry run: returns impact and conflicts without changing anything. */
export async function previewRoleLevel(roleCode, hierarchyLevel) {
  const response = await axiosClient.post(ENDPOINTS.PLATFORM.ROLE_LEVEL_PREVIEW(roleCode), {
    hierarchy_level: hierarchyLevel,
  });
  return response.data?.data;
}

export async function changeRoleLevel(roleCode, hierarchyLevel) {
  const response = await axiosClient.patch(ENDPOINTS.PLATFORM.ROLE_LEVEL(roleCode), {
    hierarchy_level: hierarchyLevel,
  });
  return response.data?.data;
}

export default {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  previewRoleLevel,
  changeRoleLevel,
};
