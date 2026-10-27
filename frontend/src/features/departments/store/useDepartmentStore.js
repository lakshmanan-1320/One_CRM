/**
 * frontend/src/features/departments/store/useDepartmentStore.js
 *
 * Zustand store for Super Admin Platform Department & Member Management.
 */

import { create } from 'zustand';
import { departmentService } from '../services/departmentService';
import { departmentMemberService } from '../services/departmentMemberService';

export const useDepartmentStore = create((set, get) => ({
  // ── Departments State ──────────────────────────────────────────────────────
  departments: [],
  pagination: {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  },
  deptStats: {
    total: 0,
    active: 0,
    inactive: 0,
  },
  isLoading: false,
  isSubmitting: false,
  togglingId: null,
  error: null,
  fieldErrors: {},

  // ── Members State ──────────────────────────────────────────────────────────
  activeDepartment: null,
  members: [],
  availableUsers: [],
  isLoadingMembers: false,
  isMemberSubmitting: false,
  togglingMemberId: null,
  memberError: null,

  /**
   * Clears general error and field-level validation errors.
   */
  clearErrors: () => set({ error: null, fieldErrors: {}, memberError: null }),

  // ── Department Actions ─────────────────────────────────────────────────────

  /**
   * Fetches all departments (optionally with pagination, search, status, and including inactive).
   */
  fetchDepartments: async (options = true) => {
    set({ isLoading: true, error: null });
    try {
      const params = typeof options === 'boolean'
        ? { includeInactive: options }
        : typeof options === 'object' && options !== null
          ? options
          : { includeInactive: true };

      const res = await departmentService.getDepartments(params);
      const deptList = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      set({
        departments: deptList,
        pagination: res?.pagination || {
          page: params.page || 1,
          limit: params.limit || 10,
          total: deptList.length,
          totalPages: 1,
        },
        deptStats: res?.stats || {
          total: deptList.length,
          active: deptList.filter((d) => d.is_active).length,
          inactive: deptList.filter((d) => !d.is_active).length,
        },
        isLoading: false,
      });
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
   */
  createDepartment: async (payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const created = await departmentService.createDepartment(payload);
      const withCounts = { ...created, active_member_count: 0, total_member_count: 0 };
      set((state) => ({
        departments: [withCounts, ...state.departments],
        isSubmitting: false,
        error: null,
        fieldErrors: {},
      }));
      return { success: true, data: withCounts };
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
   */
  updateDepartment: async (departmentId, payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const updated = await departmentService.updateDepartment(departmentId, payload);
      set((state) => ({
        departments: state.departments.map((dept) =>
          dept.department_id === departmentId ? { ...dept, ...updated } : dept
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
   */
  toggleDepartmentStatus: async (departmentId, currentStatus) => {
    const nextStatus = !currentStatus;
    set({ togglingId: departmentId });
    try {
      const updated = await departmentService.updateDepartmentStatus(departmentId, nextStatus);
      set((state) => ({
        departments: state.departments.map((dept) =>
          dept.department_id === departmentId
            ? { ...dept, is_active: nextStatus, updated_at: updated.updated_at }
            : dept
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

  // ── Department Member Actions ──────────────────────────────────────────────

  /**
   * Opens the member management modal and loads members + available users.
   */
  openMemberModal: async (department) => {
    set({
      activeDepartment: department,
      isLoadingMembers: true,
      memberError: null,
      members: [],
      availableUsers: [],
    });

    try {
      const [membersData, availableData] = await Promise.all([
        departmentMemberService.getDepartmentMembers(department.department_id),
        departmentMemberService.getAvailableUsers(department.department_id),
      ]);

      set({
        members: Array.isArray(membersData) ? membersData : [],
        availableUsers: Array.isArray(availableData) ? availableData : [],
        isLoadingMembers: false,
      });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to load department members.';
      set({ memberError: message, isLoadingMembers: false });
    }
  },

  /**
   * Closes the member management modal.
   */
  closeMemberModal: () => {
    set({
      activeDepartment: null,
      members: [],
      availableUsers: [],
      memberError: null,
      isLoadingMembers: false,
      isMemberSubmitting: false,
    });
  },

  /**
   * Adds a user to the active department.
   */
  addMember: async (departmentId, payload) => {
    set({ isMemberSubmitting: true, memberError: null });
    try {
      const newMember = await departmentMemberService.addDepartmentMember(departmentId, payload);

      set((state) => {
        // Update member list
        const updatedMembers = [newMember, ...state.members];

        // Remove user from available users
        const updatedAvailable = state.availableUsers.filter(
          (u) => u.platform_user_id !== payload.platform_user_id
        );

        // Update active department counts in departments list
        const updatedDepartments = state.departments.map((d) => {
          if (d.department_id === departmentId) {
            return {
              ...d,
              active_member_count: Number(d.active_member_count || 0) + (newMember.is_active ? 1 : 0),
              total_member_count: Number(d.total_member_count || 0) + 1,
            };
          }
          return d;
        });

        return {
          members: updatedMembers,
          availableUsers: updatedAvailable,
          departments: updatedDepartments,
          isMemberSubmitting: false,
        };
      });

      return { success: true, data: newMember };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to add member to department.';
      set({ memberError: message, isMemberSubmitting: false });
      return { success: false, error: message };
    }
  },

  /**
   * Updates a member's configuration (is_eligible_for_assignment, max_workload).
   */
  updateMember: async (departmentId, memberId, payload) => {
    set({ isMemberSubmitting: true, memberError: null });
    try {
      const updated = await departmentMemberService.updateDepartmentMember(
        departmentId,
        memberId,
        payload
      );

      set((state) => ({
        members: state.members.map((m) =>
          m.department_member_id === memberId ? { ...m, ...updated } : m
        ),
        isMemberSubmitting: false,
      }));

      return { success: true, data: updated };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to update member configuration.';
      set({ memberError: message, isMemberSubmitting: false });
      return { success: false, error: message };
    }
  },

  /**
   * Toggles member active/inactive status.
   */
  toggleMemberStatus: async (departmentId, memberId, currentStatus) => {
    const nextStatus = !currentStatus;
    set({ togglingMemberId: memberId });
    try {
      const updated = await departmentMemberService.updateDepartmentMemberStatus(
        departmentId,
        memberId,
        nextStatus
      );

      set((state) => {
        const updatedMembers = state.members.map((m) =>
          m.department_member_id === memberId ? { ...m, is_active: nextStatus } : m
        );

        // Update active count in departments list
        const delta = nextStatus ? 1 : -1;
        const updatedDepartments = state.departments.map((d) => {
          if (d.department_id === departmentId) {
            return {
              ...d,
              active_member_count: Math.max(0, Number(d.active_member_count || 0) + delta),
            };
          }
          return d;
        });

        return {
          members: updatedMembers,
          departments: updatedDepartments,
          togglingMemberId: null,
        };
      });

      return { success: true, data: updated };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to toggle member status.';
      set({ togglingMemberId: null });
      return { success: false, error: message };
    }
  },

  /**
   * Removes a member from a department.
   */
  removeMember: async (departmentId, memberId, removedUser) => {
    set({ isMemberSubmitting: true, memberError: null });
    try {
      await departmentMemberService.removeDepartmentMember(departmentId, memberId);

      set((state) => {
        const targetMember = state.members.find((m) => m.department_member_id === memberId);
        const wasActive = targetMember ? targetMember.is_active : false;

        const updatedMembers = state.members.filter(
          (m) => m.department_member_id !== memberId
        );

        // Add user back to available users
        const updatedAvailable = removedUser
          ? [...state.availableUsers, removedUser].sort((a, b) =>
              (a.platform_user_name || '').localeCompare(b.platform_user_name || '')
            )
          : state.availableUsers;

        // Decrement counts in departments list
        const updatedDepartments = state.departments.map((d) => {
          if (d.department_id === departmentId) {
            return {
              ...d,
              active_member_count: Math.max(
                0,
                Number(d.active_member_count || 0) - (wasActive ? 1 : 0)
              ),
              total_member_count: Math.max(0, Number(d.total_member_count || 0) - 1),
            };
          }
          return d;
        });

        return {
          members: updatedMembers,
          availableUsers: updatedAvailable,
          departments: updatedDepartments,
          isMemberSubmitting: false,
        };
      });

      return { success: true };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to remove member.';
      set({ memberError: message, isMemberSubmitting: false });
      return { success: false, error: message };
    }
  },
}));

export default useDepartmentStore;
