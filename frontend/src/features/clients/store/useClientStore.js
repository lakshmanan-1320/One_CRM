/**
 * frontend/src/features/clients/store/useClientStore.js
 *
 * Zustand store managing Client Creation and Client Tenant operational state.
 *
 * Architectural principles:
 * - Manages asynchronous API execution, loading indicators, and server response contracts.
 * - Form input fields & passwords remain strictly LOCAL to the form component (NEVER stored here).
 * - Handles duplicate company code, duplicate domain, and auth error translations safely.
 */

import { create } from 'zustand';
import { clientService } from '../services/clientService';

export const useClientStore = create((set) => ({
  // ── Client Creation State ──────────────────────────────────────────────────
  isCreating: false,
  createError: null,
  fieldErrors: {},
  createdClient: null,

  // ── Client List State ──────────────────────────────────────────────────────
  clients: [],
  pagination: {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  },
  clientStats: {
    total: 0,
    active: 0,
    suspended: 0,
    disabled: 0,
  },
  isLoadingClients: false,
  listError: null,

  /**
   * Submits new client provisioning request to the backend.
   *
   * @param {Object} payload - The complete client creation payload.
   * @returns {Promise<{ success: boolean, data?: Object, error?: string }>}
   */
  createClient: async (payload) => {
    set({
      isCreating: true,
      createError: null,
      fieldErrors: {},
    });

    try {
      const data = await clientService.createClient(payload);

      set({
        isCreating: false,
        createdClient: data,
        createError: null,
        fieldErrors: {},
      });

      return { success: true, data };
    } catch (err) {
      const responseData = err.response?.data;
      const errorCode = responseData?.code || responseData?.error?.code;
      const status = err.response?.status;
      let userMessage = 'Unable to create client. Please check details and try again.';
      const fieldErrors = {};

      if (errorCode === 'DUPLICATE_COMPANY_CODE') {
        userMessage = 'Company code is already in use by another client tenant.';
        fieldErrors.company_code = 'This company code is already taken. Please choose another.';
      } else if (errorCode === 'DUPLICATE_DOMAIN') {
        userMessage = 'Domain is already registered. Please choose a unique domain.';
        fieldErrors.domain = 'This domain is already registered. Please choose another.';
      } else if (status === 401) {
        userMessage = 'Your session has expired. Please log in again.';
      } else if (status === 403) {
        userMessage = 'You are not authorized to create clients. Super Admin privileges required.';
      } else if (status === 400) {
        userMessage = responseData?.message || responseData?.error?.message || 'Invalid request parameters.';
      } else if (status >= 500) {
        userMessage = 'A server error occurred during database provisioning. Please try again or contact support.';
      } else if (err.message && !err.response) {
        userMessage = err.message.includes('timeout')
          ? 'Provisioning request timed out. The database may still be initializing.'
          : 'Network error. Please check your connection.';
      }

      set({
        isCreating: false,
        createError: userMessage,
        fieldErrors,
      });

      return { success: false, error: userMessage, fieldErrors };
    }
  },

  /**
   * Resets the creation state back to initial values (used on cancel or when creating another client).
   */
  resetCreateState: () => {
    set({
      isCreating: false,
      createError: null,
      fieldErrors: {},
      createdClient: null,
    });
  },

  /**
   * Clears active create error and field errors.
   */
  clearErrors: () => {
    set({
      createError: null,
      fieldErrors: {},
    });
  },

  /**
   * Fetches the list of all active client tenants from the Master Database with pagination and search.
   */
  fetchClients: async (params = {}) => {
    set({ isLoadingClients: true, listError: null });
    try {
      const res = await clientService.getClients(params);
      const clientList = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      set({
        clients: clientList,
        pagination: res?.pagination || {
          page: params.page || 1,
          limit: params.limit || 10,
          total: clientList.length,
          totalPages: 1,
        },
        clientStats: res?.stats || {
          total: clientList.length,
          active: clientList.filter((c) => c.tenant_status === 'ACTIVE').length,
          suspended: clientList.filter((c) => c.tenant_status === 'SUSPENDED').length,
          disabled: clientList.filter((c) => c.tenant_status === 'DISABLED').length,
        },
        isLoadingClients: false,
      });
    } catch (err) {
      set({
        isLoadingClients: false,
        listError: err.response?.data?.message || 'Failed to load client tenants.',
      });
    }
  },

  // ── Update & Delete Operational State ─────────────────────────────────────
  isUpdating: false,
  updateError: null,
  isDeleting: false,
  deleteError: null,

  /**
   * Updates an existing client tenant metadata.
   */
  updateClient: async (id, payload) => {
    set({ isUpdating: true, updateError: null });
    try {
      const updated = await clientService.updateClient(id, payload);
      set((state) => ({
        isUpdating: false,
        clients: state.clients.map((c) => (c.tenant_id === id ? { ...c, ...updated } : c)),
      }));
      return { success: true, data: updated };
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.error?.message || 'Failed to update client.';
      set({ isUpdating: false, updateError: msg });
      return { success: false, error: msg };
    }
  },

  /**
   * Sets or replaces a client's logo and updates the list entry.
   * @returns {Promise<{ success: boolean, error?: string }>}
   */
  uploadClientLogo: async (id, logo) => {
    try {
      const { logo_url } = await clientService.uploadClientLogo(id, logo);
      set((state) => ({ clients: state.clients.map((c) => (c.tenant_id === id ? { ...c, logo_url } : c)) }));
      return { success: true, logo_url };
    } catch (err) {
      return { success: false, error: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to upload the logo.' };
    }
  },

  /** Removes a client's logo (company initials are shown instead). */
  removeClientLogo: async (id) => {
    try {
      await clientService.removeClientLogo(id);
      set((state) => ({ clients: state.clients.map((c) => (c.tenant_id === id ? { ...c, logo_url: null } : c)) }));
      return { success: true };
    } catch (err) {
      return { success: false, error: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to remove the logo.' };
    }
  },

  /**
   * Deletes a client tenant workspace (drops database and removes tenant record).
   */
  deleteClient: async (id) => {
    set({ isDeleting: true, deleteError: null });
    try {
      await clientService.deleteClient(id);
      set((state) => ({
        isDeleting: false,
        clients: state.clients.filter((c) => c.tenant_id !== id),
      }));
      return { success: true };
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.error?.message || 'Failed to delete client tenant.';
      set({ isDeleting: false, deleteError: msg });
      return { success: false, error: msg };
    }
  },
}));

export default useClientStore;
