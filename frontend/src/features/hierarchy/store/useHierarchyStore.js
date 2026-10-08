/**
 * frontend/src/features/hierarchy/store/useHierarchyStore.js
 *
 * Zustand Store for Organization Hierarchy & Reporting Tree.
 */

import { create } from 'zustand';
import hierarchyService from '../services/hierarchyService';

export const useHierarchyStore = create((set, get) => ({
  tree: [],
  isLoading: false,
  isSubmitting: false,
  error: null,
  selectedUser: null,
  escalationChain: [],
  isLoadingChain: false,

  clearError: () => set({ error: null }),

  fetchHierarchyTree: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await hierarchyService.getHierarchyTree();
      set({ tree: Array.isArray(data) ? data : [], isLoading: false });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to fetch organization hierarchy.';
      set({ error: message, isLoading: false });
    }
  },

  fetchEscalationChain: async (userId) => {
    if (!userId) {
      set({ escalationChain: [] });
      return;
    }
    set({ isLoadingChain: true });
    try {
      const chain = await hierarchyService.getEscalationChain(userId);
      set({ escalationChain: Array.isArray(chain) ? chain : [], isLoadingChain: false });
    } catch (err) {
      set({ escalationChain: [], isLoadingChain: false });
    }
  },

  updateReportsTo: async (userId, reportsToId) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await hierarchyService.updateUserReportsTo(userId, reportsToId);
      // Refresh tree to display latest structure
      await get().fetchHierarchyTree();
      set({ isSubmitting: false });
      return { success: true, data: updated };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to update reporting manager.';
      set({ error: message, isSubmitting: false });
      return { success: false, error: message };
    }
  },

  setSelectedUser: (user) => {
    set({ selectedUser: user });
    if (user?.platform_user_id) {
      get().fetchEscalationChain(user.platform_user_id);
    } else {
      set({ escalationChain: [] });
    }
  },
}));

export default useHierarchyStore;
