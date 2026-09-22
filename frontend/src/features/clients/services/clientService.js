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
export async function getClients() {
  const response = await axiosClient.get(ENDPOINTS.PLATFORM.CLIENTS);
  return response.data?.data || response.data;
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
export async function deleteClient(id) {
  const response = await axiosClient.delete(`${ENDPOINTS.PLATFORM.CLIENTS}/${id}`);
  return response.data?.data || response.data;
}

export const clientService = {
  createClient,
  getClients,
  getClientById,
  updateClient,
  deleteClient,
};

export default clientService;
