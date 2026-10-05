/**
 * frontend/src/features/tickets/services/ticketService.js
 *
 * API client service for Ticket Management (Client Admin & Super Admin).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

export const ticketService = {
  // ── Client Admin (Tenant) APIs ─────────────────────────────────────────────

  /**
   * Fetches active ticket categories and nested sub-categories for ticket creation.
   * Department association is maintained behind the scenes.
   */
  async getClientCategories() {
    const response = await axiosClient.get(ENDPOINTS.TENANT.TICKET_CATEGORIES);
    return response.data?.data || response.data;
  },

  /**
   * Creates a new support ticket as authenticated Client Admin.
   * Department and priority are derived server-side.
   *
   * @param {Object} payload - { subject, category_id, sub_category_id, description, attachments }
   */
  async createClientTicket(payload) {
    const response = await axiosClient.post(ENDPOINTS.TENANT.TICKETS, payload);
    return response.data?.data || response.data;
  },

  /**
   * Fetches list of tickets submitted by the authenticated Client Admin's tenant.
   *
   * @param {Object} params - { status, priority, search, page, limit }
   */
  async getClientTickets(params = {}) {
    const response = await axiosClient.get(ENDPOINTS.TENANT.TICKETS, { params });
    const payload = response.data;
    const tickets = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.tickets)
      ? payload.tickets
      : Array.isArray(payload)
      ? payload
      : [];
    const total = typeof payload?.total === 'number' ? payload.total : tickets.length;
    return { tickets, total };
  },

  /**
   * Fetches full detail of a specific client ticket including activity timeline & attachments.
   *
   * @param {string} ticketId
   */
  async getClientTicketById(ticketId) {
    const response = await axiosClient.get(ENDPOINTS.TENANT.TICKET_DETAIL(ticketId));
    return response.data?.data || response.data;
  },

  // ── Super Admin (Platform) APIs ────────────────────────────────────────────

  /**
   * Fetches platform-wide tickets across all tenants with filtering options.
   *
   * @param {Object} params - { tenant_id, department_id, priority, status, search, page, limit }
   */
  async getSuperAdminTickets(params = {}) {
    const response = await axiosClient.get(ENDPOINTS.PLATFORM.TICKETS, { params });
    const payload = response.data;
    const tickets = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.tickets)
      ? payload.tickets
      : Array.isArray(payload)
      ? payload
      : [];
    const total = typeof payload?.total === 'number' ? payload.total : tickets.length;
    return { tickets, total };
  },

  /**
   * Fetches full detail of a platform ticket for Super Admin review.
   *
   * @param {string} ticketId
   */
  async getSuperAdminTicketById(ticketId) {
    const response = await axiosClient.get(ENDPOINTS.PLATFORM.TICKET_DETAIL(ticketId));
    return response.data?.data || response.data;
  },

  /**
   * Classifies an unclassified ticket ("Needs Review") by assigning Category & Sub-Category.
   * Department and priority are derived server-side.
   *
   * @param {string} ticketId
   * @param {Object} payload - { category_id, sub_category_id }
   */
  async classifyTicket(ticketId, payload) {
    const response = await axiosClient.patch(ENDPOINTS.PLATFORM.TICKET_CLASSIFY(ticketId), payload);
    return response.data?.data || response.data;
  },

  /**
   * Fetches active ticket categories and nested sub-categories for Super Admin ticket classification.
   */
  async getPlatformCategories() {
    const response = await axiosClient.get(ENDPOINTS.PLATFORM.TICKET_CATEGORIES_LIST);
    return response.data?.data || response.data;
  },
};

export default ticketService;
