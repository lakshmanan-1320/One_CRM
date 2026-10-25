/**
 * frontend/src/features/roles/store/useRoleStore.js
 *
 * Zustand store for platform roles. Mutations never update state
 * optimistically: the role list changes only after the backend confirms.
 */

import { create } from 'zustand';
import roleService from '../services/roleService';
import { apiErrorMessage, apiErrorDetails } from '../roleHierarchy';

export const useRoleStore = create((set, get) => ({
  roles: [],
  isLoading: false,
  isSubmitting: false,
  error: null,

  fetchRoles: async ({ includeInactive = true } = {}) => {
    set({ isLoading: true, error: null });
    try {
      const roles = await roleService.getRoles({ includeInactive });
      set({ roles: Array.isArray(roles) ? roles : [], isLoading: false });
    } catch (err) {
      set({ error: apiErrorMessage(err, 'Failed to load roles.'), isLoading: false });
    }
  },

  /** Runs a mutation, then reloads the authoritative role list on success. */
  runMutation: async (mutation, fallbackMessage) => {
    set({ isSubmitting: true });
    try {
      const data = await mutation();
      await get().fetchRoles();
      set({ isSubmitting: false });
      return { success: true, data };
    } catch (err) {
      set({ isSubmitting: false });
      return {
        success: false,
        error: apiErrorMessage(err, fallbackMessage),
        details: apiErrorDetails(err),
      };
    }
  },

  createRole: (payload) => get().runMutation(() => roleService.createRole(payload), 'Failed to create role.'),

  updateRole: (roleCode, payload) =>
    get().runMutation(() => roleService.updateRole(roleCode, payload), 'Failed to update role.'),

  deleteRole: (roleCode) => get().runMutation(() => roleService.deleteRole(roleCode), 'Failed to delete role.'),

  changeRoleLevel: (roleCode, level) =>
    get().runMutation(() => roleService.changeRoleLevel(roleCode, level), 'Failed to change role level.'),
}));

export default useRoleStore;
