/**
 * frontend/src/features/departments/store/useDepartmentStore.js
 *
 * Zustand store for Super Admin Platform Department Management.
 */

import { create } from 'zustand';
import { departmentService } from '../services/departmentService';

export const useDepartmentStore = create((set, get) => ({
  // State
  departments: [],
  isLoading: false,
  isSubmitting: false,
  togglingId: null,
  error: null,
  fieldErrors: {},

  /**
   * Clears general error and field-level validation errors.
   */
  clearErrors: () => set({ error: null, fieldErrors: {} }),

  /**
   * Fetches all departments (optionally including inactive).
   */
  fetchDepartments: async (includeInactive = true) => {
    set({ isLoading: true, error: null });
    try {
      const data = await departmentService.getDepartments({ includeInactive });
      set({ departments: Array.isArray(data) ? data : [], isLoading: false });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to fetch departments.';
      set({ error: message, isLoading: false });
    }
  },

  /**
   * Creates a new department.
   *
   * @param {Object} payload - { department_name, department_code, description, is_active }
   * @returns {Promise<{ success: boolean, data?: Object, error?: string, fieldErrors?: Object }>}
   */
  createDepartment: async (payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const created = await departmentService.createDepartment(payload);
      set((state) => ({
        departments: [created, ...state.departments],
        isSubmitting: false,
        error: null,
        fieldErrors: {},
      }));
      return { success: true, data: created };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const errorCode = errorData.code;
      let userMessage = errorData.message || 'Failed to create department.';
      const fieldErrors = {};

      if (errorCode === 'DUPLICATE_DEPARTMENT_CODE') {
        fieldErrors.department_code = 'This department code is already in use. Please choose another.';
        userMessage = 'Department code already exists.';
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
   * Updates an existing department.
   *
   * @param {string} departmentId
   * @param {Object} payload - { department_name, department_code, description, is_active }
   * @returns {Promise<{ success: boolean, data?: Object, error?: string, fieldErrors?: Object }>}
   */
  updateDepartment: async (departmentId, payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const updated = await departmentService.updateDepartment(departmentId, payload);
      set((state) => ({
        departments: state.departments.map((dept) =>
          dept.department_id === departmentId ? updated : dept
        ),
        isSubmitting: false,
        error: null,
        fieldErrors: {},
      }));
      return { success: true, data: updated };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const errorCode = errorData.code;
      let userMessage = errorData.message || 'Failed to update department.';
      const fieldErrors = {};

      if (errorCode === 'DUPLICATE_DEPARTMENT_CODE') {
        fieldErrors.department_code = 'This department code is already in use. Please choose another.';
        userMessage = 'Department code already exists.';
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
   * Toggles the active/inactive status of a department.
   *
   * @param {string} departmentId
   * @param {boolean} currentStatus
   * @returns {Promise<{ success: boolean, data?: Object, error?: string }>}
   */
  toggleDepartmentStatus: async (departmentId, currentStatus) => {
    const nextStatus = !currentStatus;
    set({ togglingId: departmentId });
    try {
      const updated = await departmentService.updateDepartmentStatus(departmentId, nextStatus);
      set((state) => ({
        departments: state.departments.map((dept) =>
          dept.department_id === departmentId ? { ...dept, is_active: nextStatus, updated_at: updated.updated_at } : dept
        ),
        togglingId: null,
      }));
      return { success: true, data: updated };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to update department status.';
      set({ togglingId: null });
      return { success: false, error: message };
    }
  },
}));

export default useDepartmentStore;
