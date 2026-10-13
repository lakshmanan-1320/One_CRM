/**
 * frontend/src/features/sla/store/useSlaStore.js
 *
 * Zustand store for Super Admin Dynamic SLA Configuration.
 */

import { create } from 'zustand';
import { slaService } from '../services/slaService';

export const useSlaStore = create((set, get) => ({
  // ── State ──────────────────────────────────────────────────────────────────
  policies: [],
  isLoading: false,
  savingPriority: null,
  isResetting: false,
  error: null,
  fieldErrors: {},

  // ── Error Management ───────────────────────────────────────────────────────
  clearErrors: () => set({ error: null, fieldErrors: {} }),

  // ── Actions ────────────────────────────────────────────────────────────────

  /**
   * Fetches all SLA policies from backend.
   */
  fetchPolicies: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await slaService.getPolicies();
      set({
        policies: Array.isArray(data) ? data : [],
        isLoading: false,
      });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to fetch SLA policies.';
      set({ error: message, isLoading: false });
    }
  },

  /**
   * Updates an SLA policy for a specific priority level.
   *
   * @param {string} priority
   * @param {object} payload
   */
  updatePolicy: async (priority, payload) => {
    set({ savingPriority: priority, error: null, fieldErrors: {} });
    try {
      const updated = await slaService.updatePolicy(priority, payload);
      set((state) => ({
        policies: state.policies.map((p) =>
          p.priority.toLowerCase() === priority.toLowerCase() ? updated : p
        ),
        savingPriority: null,
      }));
      return { success: true, policy: updated };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to update SLA policy.';
      const fieldErrors = err.response?.data?.error?.details || {};
      set({ error: message, fieldErrors, savingPriority: null });
      return { success: false, error: message, fieldErrors };
    }
  },

  /**
   * Resets all SLA policies to standard default values.
   */
  resetDefaults: async () => {
    set({ isResetting: true, error: null });
    try {
      const resetPolicies = await slaService.resetDefaults();
      set({
        policies: Array.isArray(resetPolicies) ? resetPolicies : [],
        isResetting: false,
      });
      return { success: true, policies: resetPolicies };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to reset SLA policies.';
      set({ error: message, isResetting: false });
      return { success: false, error: message };
    }
  },
}));

export default useSlaStore;
