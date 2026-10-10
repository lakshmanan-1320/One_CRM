/**
 * frontend/src/services/moduleService.js
 *
 * Dedicated API service for Super Admin Module Management:
 * - Module Library catalogue (querying, details, activate, deactivate, update metadata)
 * - Module Assignment per tenant (fetching tenant entitlements tree, saving updates)
 */

import axiosClient from '../api/axiosClient';

/**
 * Fetch platform modules catalog with summary metrics and hierarchical structure.
 * Supports query filters: category, industry, status, isCore, search.
 */
export async function getModules(params = {}) {
  const response = await axiosClient.get('/platform/modules', { params });
  return response.data?.data || response.data;
}

/**
 * Fetch detailed module info including child features and tenant usage.
 */
export async function getModuleById(id) {
  const response = await axiosClient.get(`/platform/modules/${id}`);
  return response.data?.data || response.data;
}

/**
 * Activate a module globally.
 */
export async function activateModule(id) {
  const response = await axiosClient.post(`/platform/modules/${id}/activate`);
  return response.data?.data || response.data;
}

/**
 * Deactivate a module globally (protected against core modules).
 */
export async function deactivateModule(id) {
  const response = await axiosClient.post(`/platform/modules/${id}/deactivate`);
  return response.data?.data || response.data;
}

/**
 * Update module metadata (name, description, sort order).
 */
export async function updateModuleMetadata(id, data) {
  const response = await axiosClient.patch(`/platform/modules/${id}`, data);
  return response.data?.data || response.data;
}

/**
 * Fetch tenant module entitlements tree (BASE, COMMON, INDUSTRY) for a given tenant.
 */
export async function getTenantModules(tenantId) {
  const response = await axiosClient.get(`/platform/tenants/${tenantId}/modules`);
  return response.data?.data || response.data;
}

/**
 * Save tenant module entitlements in batch with transactional consistency.
 */
export async function saveTenantModules(tenantId, modules) {
  const response = await axiosClient.put(`/platform/tenants/${tenantId}/modules`, {
    modules,
  });
  return response.data?.data || response.data;
}

/**
 * Fetch list of all clients/tenants for assignment selection.
 */
export async function getClients() {
  const response = await axiosClient.get('/platform/clients');
  return response.data?.data || response.data;
}
