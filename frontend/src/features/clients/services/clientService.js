/**
 * frontend/src/features/clients/services/clientService.js
 *
 * Dedicated client management API service.
 * Isolates HTTP operations and contract transformations from UI components.
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

/**
 * Provisions a new client tenant with dedicated PostgreSQL database and initial Client Admin.
 *
 * @param {Object} payload - The complete client provisioning payload.
 * @returns {Promise<Object>} Safe response containing tenant_id, company_name, domain, status, admin info.
 */
export async function createClient(payload) {
  // Tenant provisioning runs DDL CREATE DATABASE and 52 core migrations,
  // so allow up to 60s timeout for this request.
  const response = await axiosClient.post(ENDPOINTS.PLATFORM.CLIENTS, payload, {
    timeout: 60000,
  });
  return response.data?.data || response.data;
}

/**
 * Fetches all registered client tenants from the Master Database.
 *
 * @returns {Promise<Array>} List of client tenant records.
 */
export async function getClients(params = {}) {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.CLIENTS, { params });
  return response.data;
}

/**
 * Fetches a single client tenant by ID.
 *
 * @param {string} id - The tenant UUID.
 * @returns {Promise<Object>} Detailed tenant metadata.
 */
export async function getClientById(id) {
  const response = await axiosClient.get(`${ENDPOINTS.PLATFORM.CLIENTS}/${id}`);
  return response.data?.data || response.data;
}

/**
 * Fetches common and industry-specific modules for a client.
 */
export async function getClientModuleListing(tenantId) {
  const response = await axiosClient.get(
    `${ENDPOINTS.PLATFORM.CLIENTS}/${tenantId}/module-listing`
  );

  return response.data?.data || response.data;
}

/**
 * Updates enabled/disabled status for client modules.
 */
export async function updateClientModules(tenantId, features) {
  const response = await axiosClient.patch(
    `${ENDPOINTS.PLATFORM.CLIENTS}/${tenantId}/modules`,
    { features }
  );

  return response.data?.data || response.data;
}

/**
 * Updates an existing client tenant metadata.
 *
 * @param {string} id - The tenant UUID.
 * @param {Object} payload - Fields to update.
 * @returns {Promise<Object>} Updated tenant metadata.
 */
export async function updateClient(id, payload) {
  const response = await axiosClient.put(`${ENDPOINTS.PLATFORM.CLIENTS}/${id}`, payload);
  return response.data?.data || response.data;
}

/**
 * Deletes a client tenant workspace (drops database and removes tenant record).
 *
 * @param {string} id - The tenant UUID.
 * @returns {Promise<Object>} Deletion result confirmation.
 */

/**
 * Updates the status of an existing client tenant.
 *
 * @param {string} id - The tenant UUID.
 * @param {string} status - New tenant status.
 * @returns {Promise<Object>} Updated tenant metadata.
 */
export async function updateClientStatus(id, status) {
  const response = await axiosClient.patch(
    `${ENDPOINTS.PLATFORM.CLIENTS}/${id}/status`,
    { status }
  );

  return response.data;
}

export async function deleteClient(id) {
  const response = await axiosClient.delete(`${ENDPOINTS.PLATFORM.CLIENTS}/${id}`);
  return response.data?.data || response.data;
}

/**
 * Sets or replaces a client's company logo (PNG/JPG/WebP/SVG, max 1 MB).
 * @param {string} id - tenant UUID
 * @param {{ file_name, file_type, file_content_base64 }} logo
 */
export async function uploadClientLogo(id, logo) {
  const response = await axiosClient.put(ENDPOINTS.PLATFORM.CLIENT_LOGO(id), logo);
  return response.data?.data || response.data;
}

export async function removeClientLogo(id) {
  const response = await axiosClient.delete(ENDPOINTS.PLATFORM.CLIENT_LOGO(id));
  return response.data?.data || response.data;
}

export const clientService = {
  uploadClientLogo,
  removeClientLogo,
  createClient,
  getClients,
  getClientById,
  getClientModuleListing,
  updateClientModules,
  updateClient,
  updateClientStatus,
  deleteClient,
};

export default clientService;
