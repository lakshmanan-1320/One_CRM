/**
 * frontend/src/features/catalog/store/useCatalogStore.js
 *
 * Centralized Zustand state store for Dynamic Products & Services / Catalogue.
 * Synchronizes catalog settings, dynamic field definitions, categories,
 * paginated items, metrics, and optimistic status updates.
 */

import { create } from 'zustand';
import { catalogService } from '../services/catalogService';

const getErrorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

export const useCatalogStore = create((set, get) => ({
  items: [],
  total: 0,
  metrics: {
    totalItems: 0,
    activeItems: 0,
    inactiveItems: 0,
    totalCategories: 0,
  },
  categories: [],
  // Everything here comes from the company's catalogue settings (server).
  settings: {
    item_singular: '',
    item_plural: '',
    currency: null,
    field_definitions: [],
    billing_types: [],
    tax_rates: [],
    allow_categories: true,
    types: [],
  },
  settingsLoaded: false,
  // Linked list options by source: { team_members: [{ value, label }] }
  lookupOptions: {},
  filters: {
    search: '',
    category_id: '',
    type_id: '',
    status: 'active',
    limit: 20,
    offset: 0,
    sort_by: 'created_at',
    sort_order: 'DESC',
  },
  isLoading: false,
  isSaving: false,
  isImporting: false,
  selectedItem: null,
  error: null,

  /**
   * Fetches tenant catalog settings and dynamic field schema.
   */
  fetchSettings: async (force = false) => {
    if (!force && get().settingsLoaded && get().settings?.options) {
      return get().settings;
    }
    try {
      const settings = await catalogService.getSettings();
      if (settings) {
        set({ settings, settingsLoaded: true });
      }
      return settings;
    } catch (err) {
      console.warn('[useCatalogStore] Failed to fetch settings:', err.message);
      return get().settings;
    }
  },

  /**
   * Updates tenant catalog settings (labels, currency, dynamic fields).
   */
  updateSettings: async (data) => {
    set({ isSaving: true, error: null });
    try {
      const updated = await catalogService.updateSettings(data);
      // Keep industry info and option lists that only GET /settings returns.
      set({ settings: { ...get().settings, ...updated }, isSaving: false });
      return updated;
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to update catalog settings');
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Runs a change to product types, then reloads the settings (which carry
   * the types) so every screen sees it.
   */
  saveStructure: async (call, fallbackMessage) => {
    set({ isSaving: true, error: null });
    try {
      const result = await call(catalogService);
      await get().fetchSettings(true);
      set({ isSaving: false });
      return result;
    } catch (err) {
      const msg = getErrorMessage(err, fallbackMessage);
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  createType: (data) => get().saveStructure((s) => s.createType(data), 'Could not add the product type'),
  updateType: (id, data) => get().saveStructure((s) => s.updateType(id, data), 'Could not save the product type'),
  deleteType: (id) => get().saveStructure((s) => s.deleteType(id), 'Could not delete the product type'),
  reorderTypes: (entries) => get().saveStructure((s) => s.reorderTypes(entries), 'Could not save the new order'),

  // ── One product (product page) ────────────────────────────────────────────
  product: null,
  isLoadingProduct: false,

  fetchProduct: async (id) => {
    set({ isLoadingProduct: true, error: null });
    try {
      const { item } = await catalogService.getItem(id);
      set({ product: item, isLoadingProduct: false });
      return item;
    } catch (err) {
      const msg = getErrorMessage(err, 'Could not load this product');
      set({ product: null, isLoadingProduct: false, error: msg });
      return null;
    }
  },

  /**
   * Loads (once) the options of a linked list field.
   */
  fetchLookupOptions: async (source, force = false) => {
    if (!source) return [];
    if (!force && get().lookupOptions[source]) return get().lookupOptions[source];
    try {
      const options = await catalogService.getLookupOptions(source);
      set({ lookupOptions: { ...get().lookupOptions, [source]: Array.isArray(options) ? options : [] } });
      return options;
    } catch (err) {
      console.warn('[useCatalogStore] Failed to load list:', source, err.message);
      return [];
    }
  },

  /**
   * Saves a new category order: [{ category_id, sort_order }].
   */
  reorderCategories: async (entries) => {
    const previous = get().categories;
    const order = new Map(entries.map((e) => [e.category_id, e.sort_order]));
    set({ categories: previous.map((c) => (order.has(c.category_id) ? { ...c, sort_order: order.get(c.category_id) } : c)) });
    try {
      const categories = await catalogService.reorderCategories(entries);
      if (Array.isArray(categories)) set({ categories });
    } catch (err) {
      set({ categories: previous });
      throw new Error(getErrorMessage(err, 'Failed to save the new order'));
    }
  },

  /**
   * Fetches categories list.
   */
  fetchCategories: async () => {
    try {
      const categories = await catalogService.getCategories();
      set({ categories: Array.isArray(categories) ? categories : [] });
      return categories;
    } catch (err) {
      console.warn('[useCatalogStore] Failed to fetch categories:', err.message);
      return [];
    }
  },

  /**
   * Creates a category.
   */
  createCategory: async (data) => {
    set({ isSaving: true, error: null });
    try {
      const created = await catalogService.createCategory(data);
      await get().fetchCategories();
      set({ isSaving: false });
      return created;
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to create category');
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Updates a category.
   */
  updateCategory: async (id, data) => {
    set({ isSaving: true, error: null });
    try {
      const updated = await catalogService.updateCategory(id, data);
      await get().fetchCategories();
      set({ isSaving: false });
      return updated;
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to update category');
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Deletes a category.
   */
  deleteCategory: async (id) => {
    set({ isSaving: true, error: null });
    try {
      await catalogService.deleteCategory(id);
      await get().fetchCategories();
      set({ isSaving: false });
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to delete category');
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Fetches items using the current filters.
   */
  fetchItems: async (customParams = {}) => {
    set({ isLoading: true, error: null });
    try {
      const mergedParams = {
        ...get().filters,
        ...customParams,
      };

      const res = await catalogService.getItems(mergedParams);
      set({
        items: res.items || [],
        total: res.total || 0,
        metrics: res.metrics || get().metrics,
        settings: res.settings ? { ...get().settings, ...res.settings } : get().settings,
        settingsLoaded: get().settingsLoaded || Boolean(res.settings),
        categories: res.categories || get().categories,
        filters: mergedParams,
        isLoading: false,
      });
      return res;
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to load catalogue items');
      set({ isLoading: false, error: msg });
      return null;
    }
  },

  /**
   * Updates filters and immediately refetches items.
   */
  setFilters: (newFilters) => {
    const updated = {
      ...get().filters,
      ...newFilters,
      offset: newFilters.offset !== undefined ? newFilters.offset : 0,
    };
    set({ filters: updated });
    get().fetchItems(updated);
  },

  /**
   * Creates a new item.
   */
  createItem: async (data) => {
    set({ isSaving: true, error: null });
    try {
      const created = await catalogService.createItem(data);
      await get().fetchItems();
      set({ isSaving: false });
      return created;
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to create item');
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Updates an existing item.
   */
  updateItem: async (id, data) => {
    set({ isSaving: true, error: null });
    try {
      const updated = await catalogService.updateItem(id, data);
      await get().fetchItems();
      set({ isSaving: false });
      return updated;
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to update item');
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Optimistically toggles an item between 'active' and 'inactive'.
   */
  /**
   * Sets a product's status (e.g. restore an archived product), then reloads
   * the list and the per-type counts.
   */
  updateStatus: async (id, status) => {
    try {
      await catalogService.setItemStatus(id, status);
      await Promise.all([get().fetchItems(), get().fetchSettings(true)]);
    } catch (err) {
      throw new Error(getErrorMessage(err, 'Could not update the product'));
    }
  },

  toggleItemStatus: async (id, currentStatus) => {
    const nextStatus = currentStatus === 'active' ? 'inactive' : 'active';
    const previousItems = get().items;

    // Optimistic local update
    set({
      items: previousItems.map((item) =>
        item.item_id === id ? { ...item, status: nextStatus } : item
      ),
    });

    try {
      await catalogService.setItemStatus(id, nextStatus);
      // Refresh background metrics
      const res = await catalogService.getItems(get().filters);
      if (res?.metrics) {
        set({ metrics: res.metrics });
      }
    } catch (err) {
      // Revert if failed
      set({ items: previousItems });
      const msg = getErrorMessage(err, 'Failed to update status');
      throw new Error(msg);
    }
  },

  /**
   * Archives/deletes an item.
   */
  deleteItem: async (id) => {
    set({ isSaving: true, error: null });
    try {
      await catalogService.deleteItem(id);
      await get().fetchItems();
      set({ isSaving: false });
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to delete item');
      set({ isSaving: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Imports items from an uploaded Excel or CSV file.
   */
  importItems: async (file) => {
    set({ isImporting: true, error: null });
    try {
      const result = await catalogService.importItems(file);
      await get().fetchItems();
      set({ isImporting: false });
      return result;
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to import catalogue file');
      set({ isImporting: false, error: msg });
      throw new Error(msg);
    }
  },

  /**
   * Downloads a sample template Excel sheet.
   */
  downloadTemplate: async () => {
    try {
      await catalogService.downloadTemplate();
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to download template');
      throw new Error(msg);
    }
  },

  /**
   * Exports catalogue items matching active filters.
   */
  exportItems: async () => {
    try {
      await catalogService.exportItems(get().filters);
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to export catalogue');
      throw new Error(msg);
    }
  },
}));

export default useCatalogStore;

