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
    const total = typeof payload?.pagination?.total === 'number'
      ? payload.pagination.total
      : typeof payload?.total === 'number'
      ? payload.total
      : tickets.length;
    const pagination = payload?.pagination || {
      page: Number(params.page) || 1,
      limit: Number(params.limit) || 20,
      total,
      totalPages: Math.ceil(total / (Number(params.limit) || 20)) || 1,
    };
    return { tickets, total, pagination, stats: payload?.stats || null };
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

  async getClientTicket(ticketId) {
    return this.getClientTicketById(ticketId);
  },

  /**
   * Closes a resolved ticket as Client Admin.
   *
   * @param {string} ticketId
   */
  async closeClientTicket(ticketId) {
    const response = await axiosClient.post(ENDPOINTS.TENANT.TICKET_CLOSE(ticketId));
    return response.data?.data || response.data;
  },

  /**
   * Reopens a resolved ticket with a reason.
   *
   * @param {string} ticketId
   * @param {string} reason
   */
  async reopenClientTicket(ticketId, reason) {
    const response = await axiosClient.post(ENDPOINTS.TENANT.TICKET_REOPEN(ticketId), { reason });
    return response.data?.data || response.data;
  },

  /**
   * Posts a reply in the ticket conversation thread as Client Admin.
   * Automatically moves PENDING_CLIENT -> IN_PROGRESS.
   *
   * @param {string} ticketId
   * @param {Object} payload - { message, attachments }
   */
  async postClientReply(ticketId, payload) {
    const response = await axiosClient.post(ENDPOINTS.TENANT.TICKET_REPLY(ticketId), payload);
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
    const total = typeof payload?.pagination?.total === 'number'
      ? payload.pagination.total
      : typeof payload?.total === 'number'
      ? payload.total
      : tickets.length;
    const pagination = payload?.pagination || {
      page: Number(params.page) || 1,
      limit: Number(params.limit) || 20,
      total,
      totalPages: Math.ceil(total / (Number(params.limit) || 20)) || 1,
    };
    return { tickets, total, pagination, stats: payload?.stats || null };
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

  async getPlatformTicket(ticketId) {
    return this.getSuperAdminTicketById(ticketId);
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

  /**
   * Fetches assignable department members and their live active workloads for a ticket.
   *
   * @param {string} ticketId
   */
  async getAssignableMembers(ticketId) {
    const response = await axiosClient.get(ENDPOINTS.PLATFORM.TICKET_ASSIGNABLE_MEMBERS(ticketId));
    return response.data?.data || response.data;
  },

  /**
   * Fetches the real-time duty roster and shift status for all agents across departments.
   *
   * @param {Object} params - { departmentId }
   */
  async getLiveDutyRoster(params = {}) {
    const response = await axiosClient.get(ENDPOINTS.PLATFORM.TICKET_DUTY_ROSTER, { params });
    return response.data;
  },

  /**
   * Manually assigns or reassigns a ticket to a platform user in the ticket's department.
   *
   * @param {string} ticketId
   * @param {Object} payload - { platform_user_id, override_capacity, override_reason }
   */
  async assignTicket(ticketId, payload) {
    const response = await axiosClient.patch(ENDPOINTS.PLATFORM.TICKET_ASSIGN(ticketId), payload);
    return response.data?.data || response.data;
  },

  /**
   * Retries automatic least-workload assignment on an unassigned ticket.
   *
   * @param {string} ticketId
   */
  async autoAssignTicket(ticketId) {
    const response = await axiosClient.post(ENDPOINTS.PLATFORM.TICKET_AUTO_ASSIGN(ticketId));
    return response.data;
  },

  /**
   * Updates platform ticket status (e.g. IN_PROGRESS, PENDING_CLIENT, RESOLVED, CLOSED).
   *
   * @param {string} ticketId
   * @param {Object} payload - { status, resolution_notes, reason }
   */
  async updatePlatformTicketStatus(ticketId, payload) {
    const response = await axiosClient.patch(ENDPOINTS.PLATFORM.TICKET_STATUS(ticketId), payload);
    return response.data?.data || response.data;
  },

  /**
   * Posts a message or internal note to a ticket thread.
   *
   * @param {string} ticketId
   * @param {Object} payload - { message, is_internal, mark_waiting_for_client, attachments }
   */
  async postPlatformMessage(ticketId, payload) {
    const response = await axiosClient.post(ENDPOINTS.PLATFORM.TICKET_MESSAGES(ticketId), payload);
    return response.data?.data || response.data;
  },

  /**
   * Downloads an attachment file directly via browser Blob.
   *
   * @param {string} attachmentId
   * @param {string} fileName
   * @param {boolean} isTenant
   */
  async downloadAttachment(attachmentId, fileName = 'attachment', isTenant = false) {
    const url = isTenant
      ? ENDPOINTS.TENANT.TICKET_ATTACHMENT_DOWNLOAD(attachmentId)
      : ENDPOINTS.PLATFORM.TICKET_ATTACHMENT_DOWNLOAD(attachmentId);

    const response = await axiosClient.get(url, { responseType: 'blob' });
    const contentType = response.headers['content-type'] || 'application/octet-stream';
    const blob = new Blob([response.data], { type: contentType });
    const downloadUrl = window.URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      window.URL.revokeObjectURL(downloadUrl);
    }, 100);
  },

  /**
   * Loads attachment as a temporary Blob URL for inline viewing (modal / lightbox).
   *
   * @param {string} attachmentId
   * @param {boolean} isTenant
   * @returns {Promise<string>} Blob URL (caller should revokeObjectURL when done)
   */
  async getAttachmentBlobUrl(attachmentId, isTenant = false) {
    const url = isTenant
      ? `${ENDPOINTS.TENANT.TICKET_ATTACHMENT_DOWNLOAD(attachmentId)}?inline=true`
      : `${ENDPOINTS.PLATFORM.TICKET_ATTACHMENT_DOWNLOAD(attachmentId)}?inline=true`;

    const response = await axiosClient.get(url, { responseType: 'blob' });
    const contentType = response.headers['content-type'] || 'application/octet-stream';
    const blob = new Blob([response.data], { type: contentType });
    return window.URL.createObjectURL(blob);
  },

  /**
   * Marks unread messages as read on a ticket.
   *
   * @param {string} ticketId
   * @param {boolean} isTenant
   */
  async markTicketAsRead(ticketId, isTenant = false) {
    const url = isTenant
      ? ENDPOINTS.TENANT.TICKET_READ(ticketId)
      : ENDPOINTS.PLATFORM.TICKET_READ(ticketId);
    const response = await axiosClient.patch(url);
    return response.data?.data || response.data;
  },
};

export default ticketService;
