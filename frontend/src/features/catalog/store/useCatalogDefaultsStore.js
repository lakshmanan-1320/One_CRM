/**
 * frontend/src/features/catalog/store/useCatalogDefaultsStore.js
 *
 * Super Admin: industry catalogue defaults (what a new company starts with).
 */

import { create } from 'zustand';
import { catalogDefaultsService } from '../services/catalogDefaultsService';

const getErrorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

export const useCatalogDefaultsStore = create((set, get) => ({
  templates: [],
  currencies: [],
  lookupSources: [],
  isLoading: false,
  isSaving: false,
  error: null,

  fetchOverview: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await catalogDefaultsService.getOverview();
      set({
        templates: data?.templates || [],
        currencies: data?.currencies || [],
        lookupSources: data?.lookupSources || [],
        isLoading: false,
      });
    } catch (err) {
      set({ isLoading: false, error: getErrorMessage(err, 'Could not load the industry defaults') });
    }
  },

  saveTemplate: async (industryKey, data) => {
    set({ isSaving: true });
    try {
      const saved = await catalogDefaultsService.updateTemplate(industryKey, data);
      set({
        templates: get().templates.map((t) => (t.industry_key === industryKey ? saved : t)),
        isSaving: false,
      });
      return saved;
    } catch (err) {
      set({ isSaving: false });
      throw new Error(getErrorMessage(err, 'Could not save these defaults'));
    }
  },

  createTemplate: async (data) => {
    set({ isSaving: true });
    try {
      const created = await catalogDefaultsService.createTemplate(data);
      set({
        templates: [...get().templates, created].sort((a, b) => a.industry_name.localeCompare(b.industry_name)),
        isSaving: false,
      });
      return created;
    } catch (err) {
      set({ isSaving: false });
      throw new Error(getErrorMessage(err, 'Could not add the industry'));
    }
  },
}));

export default useCatalogDefaultsStore;
