/**
 * frontend/src/features/account/store/useAccountStore.js
 *
 * Zustand store for My Profile (the signed-in client user's own account).
 * Passwords are never stored here; they stay local to the form.
 */

import { create } from 'zustand';
import { accountService } from '../services/accountService';

const errorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

const toFieldErrors = (err) => {
  const details = err.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(
    details.filter((d) => Array.isArray(d.path) && d.path.length).map((d) => [d.path[0], d.message])
  );
};

export const useAccountStore = create((set) => ({
  me: null,
  isLoading: false,
  isSaving: false,
  isChangingPassword: false,
  error: null,
  fieldErrors: {},

  fetchMe: async () => {
    set({ isLoading: true, error: null });
    try {
      const me = await accountService.getMyProfile();
      set({ me, isLoading: false });
      return me;
    } catch (err) {
      set({ isLoading: false, error: errorMessage(err, 'Failed to load your profile.') });
      return null;
    }
  },

  /** @returns {Promise<{ success: boolean, error?: string }>} */
  saveMe: async (changes) => {
    set({ isSaving: true, error: null, fieldErrors: {} });
    try {
      const me = await accountService.updateMyProfile(changes);
      set({ me, isSaving: false });
      return { success: true };
    } catch (err) {
      const msg = errorMessage(err, 'Failed to save your profile.');
      set({ isSaving: false, error: msg, fieldErrors: toFieldErrors(err) });
      return { success: false, error: msg };
    }
  },

  /** On success the server revokes all sessions; the caller signs the user out. */
  changePassword: async (passwords) => {
    set({ isChangingPassword: true });
    try {
      await accountService.changePassword(passwords);
      set({ isChangingPassword: false });
      return { success: true };
    } catch (err) {
      set({ isChangingPassword: false });
      return { success: false, error: errorMessage(err, 'Unable to change password.') };
    }
  },

  clearErrors: () => set({ error: null, fieldErrors: {} }),
  reset: () => set({ me: null, isLoading: false, isSaving: false, isChangingPassword: false, error: null, fieldErrors: {} }),
}));

export default useAccountStore;
