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
export async function getTenantLeadFormPermission(tenantId) {
  const response = await axiosClient.get(`/platform/tenants/${tenantId}/lead-form-permission`);
  return response.data?.data || response.data;
}

export async function updateTenantLeadFormPermission(tenantId, canCustomize) {
  const response = await axiosClient.patch(`/platform/tenants/${tenantId}/lead-form-permission`, {
    can_customize_lead_form: canCustomize,
  });
  return response.data?.data || response.data;
}

export async function getLeadFormTemplate() {
  const response = await axiosClient.get('/platform/lead-form-template');
  return response.data?.data || response.data;
}

export async function updateLeadFormTemplate(fields) {
  const response = await axiosClient.put('/platform/lead-form-template', { fields });
  return response.data?.data || response.data;
}

export async function getClients() {
  const response = await axiosClient.get('/platform/clients');
  return response.data?.data || response.data;
}

/**
 * Lead Integration Providers platform administration
 */
export async function getPlatformLeadProviders() {
  const response = await axiosClient.get('/platform/lead-integrations/providers');
  return response.data?.data || response.data;
}

export async function updateGlobalLeadProvider(providerCode, defaultEnabled) {
  const response = await axiosClient.patch(`/platform/lead-integrations/providers/${providerCode}`, {
    default_enabled: defaultEnabled
  });
  return response.data?.data || response.data;
}

export async function getTenantLeadProviderOverrides(tenantId) {
  const response = await axiosClient.get(`/platform/tenants/${tenantId}/lead-integrations/overrides`);
  return response.data?.data || response.data;
}

export async function updateTenantLeadProviderOverride(tenantId, providerCode, enabled) {
  const response = await axiosClient.patch(`/platform/tenants/${tenantId}/lead-integrations/overrides/${providerCode}`, {
    enabled
  });
  return response.data?.data || response.data;
}

export async function getTenantLeadIntegrationHealth(tenantId) {
  const response = await axiosClient.get(`/platform/tenants/${tenantId}/lead-integrations/health`);
  return response.data?.data || response.data;
}

export async function getTenantIntegrationsMatrix(params = {}) {
  const response = await axiosClient.get('/platform/lead-integrations/matrix', { params });
  return response.data?.data || response.data;
}

export async function updateTenantMasterSwitch(tenantId, enabled) {
  const response = await axiosClient.patch(`/platform/tenants/${tenantId}/lead-integrations/master-switch`, { enabled });
  return response.data?.data || response.data;
}

export async function bulkOverrideTenantProviders(payload) {
  const response = await axiosClient.post('/platform/lead-integrations/bulk-override', payload);
  return response.data?.data || response.data;
}

export async function getIntegrationsPolicy() {
  const response = await axiosClient.get('/platform/lead-integrations/policy');
  return response.data?.data || response.data;
}

export async function updateIntegrationsPolicy(payload) {
  const response = await axiosClient.patch('/platform/lead-integrations/policy', payload);
  return response.data?.data || response.data;
}
