/**
 * frontend/src/features/company/store/useCompanyProfileStore.js
 *
 * Zustand store for the client's Company Profile. Also the source of the
 * company name + logo shown in the client sidebar.
 *
 * - Form inputs stay local to the page; only server state lives here.
 * - Validation errors from the server are mapped to `fieldErrors` by field name.
 */

import { create } from 'zustand';
import { companyProfileService } from '../services/companyProfileService';

const errorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

/** Maps a VALIDATION_ERROR response to { field: message }. */
const toFieldErrors = (err) => {
  const details = err.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(
    details.filter((d) => Array.isArray(d.path) && d.path.length).map((d) => [d.path[0], d.message])
  );
};

export const useCompanyProfileStore = create((set, get) => ({
  profile: null,
  isLoading: false,
  isSaving: false,
  isLogoBusy: false,
  error: null,
  fieldErrors: {},

  /** Loads the profile once; pass { force: true } to refresh. */
  fetchProfile: async ({ force = false } = {}) => {
    if (get().isLoading || (get().profile && !force)) return get().profile;
    set({ isLoading: true, error: null });
    try {
      const profile = await companyProfileService.getCompanyProfile();
      set({ profile, isLoading: false });
      return profile;
    } catch (err) {
      set({ isLoading: false, error: errorMessage(err, 'Failed to load the company profile.') });
      return null;
    }
  },

  /**
   * Saves only the changed, editable fields.
   * @returns {Promise<{ success: boolean, error?: string }>}
   */
  saveProfile: async (changes) => {
    set({ isSaving: true, error: null, fieldErrors: {} });
    try {
      const profile = await companyProfileService.updateCompanyProfile(changes);
      set({ profile, isSaving: false });
      return { success: true };
    } catch (err) {
      const msg = errorMessage(err, 'Failed to save the company profile.');
      set({ isSaving: false, error: msg, fieldErrors: toFieldErrors(err) });
      return { success: false, error: msg };
    }
  },

  uploadLogo: async (logo) => {
    set({ isLogoBusy: true, error: null });
    try {
      const { logo_url } = await companyProfileService.uploadCompanyLogo(logo);
      set((state) => ({ isLogoBusy: false, profile: state.profile ? { ...state.profile, logo_url } : state.profile }));
      return { success: true };
    } catch (err) {
      const msg = errorMessage(err, 'Failed to upload the logo.');
      set({ isLogoBusy: false, error: msg });
      return { success: false, error: msg };
    }
  },

  removeLogo: async () => {
    set({ isLogoBusy: true, error: null });
    try {
      await companyProfileService.removeCompanyLogo();
      set((state) => ({ isLogoBusy: false, profile: state.profile ? { ...state.profile, logo_url: null } : state.profile }));
      return { success: true };
    } catch (err) {
      const msg = errorMessage(err, 'Failed to remove the logo.');
      set({ isLogoBusy: false, error: msg });
      return { success: false, error: msg };
    }
  },

  clearErrors: () => set({ error: null, fieldErrors: {} }),

  /** Called on logout so the next user never sees the previous company. */
  reset: () => set({ profile: null, isLoading: false, isSaving: false, isLogoBusy: false, error: null, fieldErrors: {} }),
}));

export default useCompanyProfileStore;
