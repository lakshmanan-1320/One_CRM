/**
 * frontend/src/features/shifts/store/useShiftStore.js
 *
 * Zustand store for Super Admin Dynamic Shift Management & Member Assignments.
 */

import { create } from 'zustand';
import { shiftService } from '../services/shiftService';
import { shiftMemberService } from '../services/shiftMemberService';

export const useShiftStore = create((set, get) => ({
  // ── Shifts State ───────────────────────────────────────────────────────────
  shifts: [],
  isLoading: false,
  isSubmitting: false,
  togglingId: null,
  error: null,
  fieldErrors: {},

  // ── Members State ──────────────────────────────────────────────────────────
  activeShift: null,
  members: [],
  availableUsers: [],
  isLoadingMembers: false,
  isMemberSubmitting: false,
  memberError: null,

  clearErrors: () => set({ error: null, fieldErrors: {}, memberError: null }),

  // ── Shift Master Actions ───────────────────────────────────────────────────

  fetchShifts: async (includeInactive = true, search = '') => {
    set({ isLoading: true, error: null });
    try {
      const data = await shiftService.getShifts({ includeInactive, search });
      set({ shifts: Array.isArray(data) ? data : [], isLoading: false });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to fetch shifts.';
      set({ error: message, isLoading: false });
    }
  },

  createShift: async (payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const created = await shiftService.createShift(payload);
      const withCounts = { ...created, active_member_count: 0, total_member_count: 0 };
      set((state) => ({
        shifts: [withCounts, ...state.shifts],
        isSubmitting: false,
        error: null,
        fieldErrors: {},
      }));
      return { success: true, data: withCounts };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const errorCode = errorData.code;
      let userMessage = errorData.message || 'Failed to create shift.';
      const fieldErrors = {};

      if (errorCode === 'DUPLICATE_SHIFT_CODE') {
        fieldErrors.shift_code = 'This shift code is already in use. Please choose another.';
        userMessage = 'Shift code already exists.';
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

  updateShift: async (shiftId, payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const updated = await shiftService.updateShift(shiftId, payload);
      set((state) => ({
        shifts: state.shifts.map((s) =>
          s.shift_id === shiftId
            ? { ...s, ...updated }
            : s
        ),
        activeShift:
          state.activeShift?.shift_id === shiftId
            ? { ...state.activeShift, ...updated }
            : state.activeShift,
        isSubmitting: false,
        error: null,
        fieldErrors: {},
      }));
      return { success: true, data: updated };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const errorCode = errorData.code;
      let userMessage = errorData.message || 'Failed to update shift.';
      const fieldErrors = {};

      if (errorCode === 'DUPLICATE_SHIFT_CODE') {
        fieldErrors.shift_code = 'This shift code is already in use.';
        userMessage = 'Shift code already in use.';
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

  toggleShiftStatus: async (shiftId, currentStatus) => {
    const nextStatus = !currentStatus;
    set({ togglingId: shiftId, error: null });
    try {
      const updated = await shiftService.updateShiftStatus(shiftId, nextStatus);
      set((state) => ({
        shifts: state.shifts.map((s) =>
          s.shift_id === shiftId ? { ...s, is_active: nextStatus } : s
        ),
        togglingId: null,
      }));
      return { success: true, is_active: nextStatus, data: updated };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to toggle shift status.';
      set({ togglingId: null, error: message });
      return { success: false, error: message };
    }
  },

  deleteShift: async (shiftId) => {
    set({ isSubmitting: true, error: null });
    try {
      await shiftService.deleteShift(shiftId);
      set((state) => ({
        shifts: state.shifts.filter((s) => s.shift_id !== shiftId),
        isSubmitting: false,
      }));
      return { success: true };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const message = errorData.message || err.message || 'Failed to delete shift.';
      set({ isSubmitting: false, error: message });
      return { success: false, error: message, code: errorData.code };
    }
  },

  // ── Member Modal & Assignments ─────────────────────────────────────────────

  openMemberModal: (shift) => {
    set({
      activeShift: shift,
      members: [],
      availableUsers: [],
      isLoadingMembers: true,
      memberError: null,
    });
    get().fetchShiftMembers(shift.shift_id);
    get().fetchAvailableUsers(shift.shift_id);
  },

  closeMemberModal: () => {
    set({
      activeShift: null,
      members: [],
      availableUsers: [],
      isLoadingMembers: false,
      isMemberSubmitting: false,
      memberError: null,
    });
  },

  fetchShiftMembers: async (shiftId) => {
    set({ isLoadingMembers: true, memberError: null });
    try {
      const members = await shiftMemberService.getShiftMembers(shiftId, { includeInactive: true });
      set({ members: Array.isArray(members) ? members : [], isLoadingMembers: false });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to fetch shift members.';
      set({ memberError: message, isLoadingMembers: false });
    }
  },

  fetchAvailableUsers: async (shiftId) => {
    try {
      const users = await shiftMemberService.getAvailableUsers(shiftId);
      set({ availableUsers: Array.isArray(users) ? users : [] });
    } catch (err) {
      console.error('Failed to load available users:', err);
    }
  },

  assignMember: async (shiftId, payload) => {
    set({ isMemberSubmitting: true, memberError: null });
    try {
      const newMember = await shiftMemberService.assignShiftMember(shiftId, payload);
      set((state) => ({
        members: [newMember, ...state.members],
        shifts: state.shifts.map((s) =>
          s.shift_id === shiftId
            ? {
                ...s,
                active_member_count: s.active_member_count + (newMember.is_active ? 1 : 0),
                total_member_count: s.total_member_count + 1,
              }
            : s
        ),
        isMemberSubmitting: false,
      }));
      // Refresh available users list
      get().fetchAvailableUsers(shiftId);
      return { success: true, data: newMember };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const message = errorData.message || err.message || 'Failed to assign employee to shift.';
      set({ isMemberSubmitting: false, memberError: message });
      return { success: false, error: message, code: errorData.code };
    }
  },

  updateMemberAssignment: async (shiftId, userShiftId, payload) => {
    set({ isMemberSubmitting: true, memberError: null });
    try {
      const updated = await shiftMemberService.updateShiftMember(shiftId, userShiftId, payload);
      set((state) => ({
        members: state.members.map((m) =>
          m.user_shift_id === userShiftId ? { ...m, ...updated } : m
        ),
        isMemberSubmitting: false,
      }));
      return { success: true, data: updated };
    } catch (err) {
      const errorData = err.response?.data?.error || err.response?.data || {};
      const message = errorData.message || err.message || 'Failed to update assignment.';
      set({ isMemberSubmitting: false, memberError: message });
      return { success: false, error: message };
    }
  },

  removeMemberAssignment: async (shiftId, userShiftId) => {
    set({ isMemberSubmitting: true, memberError: null });
    try {
      await shiftMemberService.removeShiftMember(shiftId, userShiftId);
      set((state) => {
        const removed = state.members.find((m) => m.user_shift_id === userShiftId);
        return {
          members: state.members.filter((m) => m.user_shift_id !== userShiftId),
          shifts: state.shifts.map((s) =>
            s.shift_id === shiftId
              ? {
                  ...s,
                  active_member_count: Math.max(
                    0,
                    s.active_member_count - (removed?.is_active ? 1 : 0)
                  ),
                  total_member_count: Math.max(0, s.total_member_count - 1),
                }
              : s
          ),
          isMemberSubmitting: false,
        };
      });
      get().fetchAvailableUsers(shiftId);
      return { success: true };
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to remove shift assignment.';
      set({ isMemberSubmitting: false, memberError: message });
      return { success: false, error: message };
    }
  },
}));

export default useShiftStore;
