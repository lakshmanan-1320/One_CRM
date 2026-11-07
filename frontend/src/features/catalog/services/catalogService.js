/**
 * frontend/src/features/catalog/services/catalogService.js
 *
 * Client API service for Dynamic Products & Services / Catalogue.
 * Interfaces with backend /api/catalog endpoints via central axiosClient.
 */

import { axiosClient } from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

const unwrap = (response) => response.data?.data ?? response.data;
const C = ENDPOINTS.CATALOG;

export const catalogService = {
  /**
   * Fetches tenant catalog settings, entity labels, and dynamic field schemas.
   */
  async getSettings() {
    return unwrap(await axiosClient.get(C.SETTINGS));
  },

  /**
   * Updates tenant catalog settings (singular/plural names, dynamic fields).
   */
  async updateSettings(data) {
    return unwrap(await axiosClient.put(C.SETTINGS, data));
  },

  // ── Product types ──────────────────────────────────────────────────────────
  async createType(data) {
    return unwrap(await axiosClient.post(C.TYPES, data));
  },
  async updateType(id, data) {
    return unwrap(await axiosClient.put(C.TYPE_DETAIL(id), data));
  },
  async deleteType(id) {
    return unwrap(await axiosClient.delete(C.TYPE_DETAIL(id)));
  },
  async reorderTypes(entries) {
    return unwrap(await axiosClient.put(C.TYPES_REORDER, { entries }));
  },


  /**
   * Options of a linked list field (e.g. team members): [{ value, label }].
   */
  async getLookupOptions(source) {
    return unwrap(await axiosClient.get(C.LOOKUP(source)));
  },

  /**
   * Saves a new order for categories: [{ category_id, sort_order }].
   */
  async reorderCategories(entries) {
    return unwrap(await axiosClient.put(C.CATEGORIES_REORDER, { entries }));
  },

  /**
   * Fetches categories list.
   */
  async getCategories(params = {}) {
    return unwrap(await axiosClient.get(C.CATEGORIES, { params }));
  },

  /**
   * Creates a new category.
   */
  async createCategory(data) {
    return unwrap(await axiosClient.post(C.CATEGORIES, data));
  },

  /**
   * Updates an existing category.
   */
  async updateCategory(id, data) {
    return unwrap(await axiosClient.put(C.CATEGORY_DETAIL(id), data));
  },

  /**
   * Deletes a category.
   */
  async deleteCategory(id) {
    return unwrap(await axiosClient.delete(C.CATEGORY_DETAIL(id)));
  },

  /**
   * Fetches paginated catalog items with multi-criteria filtering.
   */
  async getItems(params = {}) {
    return unwrap(await axiosClient.get(C.ITEMS, { params }));
  },

  /**
   * Fetches a single item by ID.
   */
  async getItem(id) {
    return unwrap(await axiosClient.get(C.ITEM_DETAIL(id)));
  },

  /**
   * Creates a new catalog item.
   */
  async createItem(data) {
    return unwrap(await axiosClient.post(C.ITEMS, data));
  },

  /**
   * Updates an existing catalog item.
   */
  async updateItem(id, data) {
    return unwrap(await axiosClient.put(C.ITEM_DETAIL(id), data));
  },

  /**
   * Toggles item active/inactive status.
   */
  async setItemStatus(id, status) {
    return unwrap(await axiosClient.patch(C.ITEM_STATUS(id), { status }));
  },

  /**
   * Soft deletes / archives an item.
   */
  async deleteItem(id) {
    return unwrap(await axiosClient.delete(C.ITEM_DETAIL(id)));
  },

  /**
   * Downloads a pre-formatted Excel template matching the tenant's current schema.
   */
  async downloadTemplate() {
    const response = await axiosClient.get(C.TEMPLATE, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'catalog_import_template.xlsx');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  /**
   * Exports the filtered catalogue to an Excel spreadsheet.
   */
  async exportItems(params = {}) {
    const response = await axiosClient.get(C.EXPORT, {
      params,
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'catalog_export.xlsx');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  /**
   * Uploads an Excel or CSV file to bulk import catalogue items.
   */
  async importItems(file) {
    const formData = new FormData();
    formData.append('file', file);
    return unwrap(
      await axiosClient.post(C.IMPORT, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    );
  },

  // ── Lead Bridge APIs ────────────────────────────────────────────────────────

  /**
   * Gets items associated with a lead.
   */
  async getLeadItems(leadId) {
    return unwrap(await axiosClient.get(C.LEAD_ITEMS(leadId)));
  },

  /**
   * Links a product/course of interest to a lead.
   */
  async linkLeadItem(leadId, payload) {
    return unwrap(await axiosClient.post(C.LEAD_ITEMS(leadId), payload));
  },

  /**
   * Unlinks an item from a lead.
   */
  async unlinkLeadItem(leadId, itemId) {
    return unwrap(await axiosClient.delete(C.LEAD_ITEM_REMOVE(leadId, itemId)));
  },
};

export default catalogService;

