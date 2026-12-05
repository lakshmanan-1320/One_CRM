/**
 * frontend/src/features/ticket-categories/store/useTicketCategoryStore.js
 *
 * Zustand store for Super Admin Ticket Categories & Sub-Categories management.
 */

import { create } from 'zustand';
import { ticketCategoryService } from '../services/ticketCategoryService';
import { departmentService } from '../../departments/services/departmentService';

export const useTicketCategoryStore = create((set, get) => ({
  // ── State ──────────────────────────────────────────────────────────────────
  categories: [],
  categoryPagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  categoryStats: null,
  departments: [],
  parentCategories: [],
  isLoading: false,
  isLoadingParents: false,
  isSubmitting: false,
  togglingId: null,
  deletingId: null,
  error: null,
  fieldErrors: {},

  // ── Error Management ───────────────────────────────────────────────────────
  clearErrors: () => set({ error: null, fieldErrors: {} }),

  // ── Actions ────────────────────────────────────────────────────────────────

  /**
   * Fetches all categories with applied query filters.
   */
  fetchCategories: async (filters = { includeInactive: true }) => {
    set({ isLoading: true, error: null });
    try {
      const data = await ticketCategoryService.getCategories(filters);
      if (data && data.pagination) {
        set({
          categories: data.categories || [],
          categoryPagination: data.pagination,
          categoryStats: data.stats || null,
          isLoading: false,
        });
      } else {
        const catList = Array.isArray(data) ? data : [];
        set({
          categories: catList,
          categoryPagination: {
            page: 1,
            limit: catList.length || 15,
            total: catList.length,
            totalPages: 1,
          },
          isLoading: false,
        });
      }
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to fetch ticket categories.';
      set({ error: message, isLoading: false });
    }
  },

  /**
   * Fetches active departments for filtering and modal dropdowns.
   */
  fetchDepartments: async () => {
    try {
      const data = await departmentService.getDepartments({ includeInactive: false });
      // The endpoint answers { data: [...] }; accept a bare array too (same as useDepartmentStore).
      set({ departments: Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [] });
    } catch (err) {
      console.error('[useTicketCategoryStore] Error fetching departments:', err);
    }
  },

  /**
   * Fetches parent categories for a specific department (for sub-category parent selection).
   */
  fetchParentsForDepartment: async (departmentId) => {
    if (!departmentId) {
      set({ parentCategories: [], isLoadingParents: false });
      return;
    }
    set({ isLoadingParents: true });
    try {
      const data = await ticketCategoryService.getParentCategories(departmentId, {
        includeInactive: false,
      });
      set({
        parentCategories: Array.isArray(data) ? data : [],
        isLoadingParents: false,
      });
    } catch (err) {
      console.error('[useTicketCategoryStore] Error fetching parent categories:', err);
      set({ parentCategories: [], isLoadingParents: false });
    }
  },

  /**
   * Creates a new category or sub-category.
   */
  createCategory: async (payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const created = await ticketCategoryService.createCategory(payload);
      set((state) => {
        // If it's a sub-category, update parent's sub_category_count in state
        const updatedCategories = state.categories.map((c) => {
          if (created.parent_category_id && c.category_id === created.parent_category_id) {
            return {
              ...c,
              sub_category_count: Number(c.sub_category_count || 0) + 1,
            };
          }
          return c;
        });

        return {
          categories: [...updatedCategories, created],
          isSubmitting: false,
          error: null,
          fieldErrors: {},
        };
      });
      return { success: true, data: created };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const errorCode = errorData.code;
      let userMessage = errorData.message || 'Failed to create ticket category.';
      const fieldErrors = {};

      if (errorCode === 'DUPLICATE_CATEGORY_CODE') {
        fieldErrors.category_code = 'This code is already in use in this department.';
        userMessage = 'Category code already exists in this department.';
      } else if (Array.isArray(errorData.details)) {
        errorData.details.forEach((issue) => {
          const field = issue.path?.[0] || 'general';
          fieldErrors[field] = issue.message;
        });
      }

      set({ isSubmitting: false, error: userMessage, fieldErrors });
      return { success: false, error: userMessage, fieldErrors };
    }
  },

  /**
   * Updates an existing category or sub-category.
   */
  updateCategory: async (categoryId, payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const updated = await ticketCategoryService.updateCategory(categoryId, payload);
      set((state) => ({
        categories: state.categories.map((cat) =>
          cat.category_id === categoryId ? { ...cat, ...updated } : cat
        ),
        isSubmitting: false,
        error: null,
        fieldErrors: {},
      }));
      return { success: true, data: updated };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const errorCode = errorData.code;
      let userMessage = errorData.message || 'Failed to update ticket category.';
      const fieldErrors = {};

      if (errorCode === 'DUPLICATE_CATEGORY_CODE') {
        fieldErrors.category_code = 'This code is already in use in this department.';
        userMessage = 'Category code already exists in this department.';
      } else if (Array.isArray(errorData.details)) {
        errorData.details.forEach((issue) => {
          const field = issue.path?.[0] || 'general';
          fieldErrors[field] = issue.message;
        });
      }

      set({ isSubmitting: false, error: userMessage, fieldErrors });
      return { success: false, error: userMessage, fieldErrors };
    }
  },

  /**
   * Toggles the active/inactive status of a category.
   * If deactivating a parent category, cascade-updates child categories in state.
   */
  toggleCategoryStatus: async (categoryId, currentStatus) => {
    const nextStatus = !currentStatus;
    set({ togglingId: categoryId });
    try {
      const result = await ticketCategoryService.updateCategoryStatus(categoryId, nextStatus);
      const updated = result.category || result;

      set((state) => {
        const isParent = !updated.parent_category_id;
        const updatedCategories = state.categories.map((cat) => {
          if (cat.category_id === categoryId) {
            return { ...cat, is_active: nextStatus, updated_at: updated.updated_at };
          }
          // If deactivating a parent, also mark its children as inactive in local state
          if (isParent && !nextStatus && cat.parent_category_id === categoryId) {
            return { ...cat, is_active: false };
          }
          return cat;
        });

        return {
          categories: updatedCategories,
          togglingId: null,
        };
      });

      return {
        success: true,
        data: updated,
        deactivatedChildrenCount: result.deactivated_children_count || 0,
      };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to update category status.';
      set({ togglingId: null });
      return { success: false, error: message };
    }
  },

  /**
   * Deletes a category if it has no sub-categories.
   */
  deleteCategory: async (categoryId) => {
    set({ deletingId: categoryId });
    try {
      await ticketCategoryService.deleteCategory(categoryId);
      set((state) => {
        const target = state.categories.find((c) => c.category_id === categoryId);
        const parentId = target?.parent_category_id;

        const updatedCategories = state.categories
          .filter((c) => c.category_id !== categoryId)
          .map((c) => {
            if (parentId && c.category_id === parentId) {
              return {
                ...c,
                sub_category_count: Math.max(0, Number(c.sub_category_count || 0) - 1),
              };
            }
            return c;
          });

        return {
          categories: updatedCategories,
          deletingId: null,
        };
      });
      return { success: true };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to delete category.';
      set({ deletingId: null });
      return { success: false, error: message };
    }
  },
}));

export default useTicketCategoryStore;
