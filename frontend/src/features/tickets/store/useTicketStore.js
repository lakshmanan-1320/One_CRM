/**
 * frontend/src/features/tickets/store/useTicketStore.js
 *
 * Zustand store for Core Ticket Management (Client Admin creation/list & Super Admin portal).
 */

import { create } from 'zustand';
import { ticketService } from '../services/ticketService';

export const useTicketStore = create((set, get) => ({
  // ── Client Admin State ─────────────────────────────────────────────────────
  clientTickets: [],
  clientPagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  clientStats: null,
  clientCategories: [],
  isLoadingCategories: false,

  // ── Super Admin (Platform) State ───────────────────────────────────────────
  platformTickets: [],
  platformPagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  platformStats: null,

  // ── Shared Detail & Async State ────────────────────────────────────────────
  activeTicket: null,
  isLoadingTicket: false,
  isLoading: false,
  isSubmitting: false,
  error: null,
  fieldErrors: {},

  // ── Error Management ───────────────────────────────────────────────────────
  clearErrors: () => set({ error: null, fieldErrors: {} }),
  clearActiveTicket: () => set({ activeTicket: null }),

  /**
   * Optimistically updates a ticket in local state (both platform & client arrays).
   */
  updateTicketInList: (ticketId, patch) => {
    if (!ticketId || !patch) return;
    set((state) => ({
      platformTickets: state.platformTickets.map((t) =>
        t.ticket_id === ticketId ? { ...t, ...patch } : t
      ),
      clientTickets: state.clientTickets.map((t) =>
        t.ticket_id === ticketId ? { ...t, ...patch } : t
      ),
      activeTicket:
        state.activeTicket?.ticket_id === ticketId
          ? { ...state.activeTicket, ...patch }
          : state.activeTicket,
    }));
  },

  // ── Client Admin Actions ───────────────────────────────────────────────────

  /**
   * Fetches active category hierarchy for Client Admin ticket creation.
   */
  fetchClientCategories: async () => {
    set({ isLoadingCategories: true, error: null });
    try {
      const data = await ticketService.getClientCategories();
      set({
        clientCategories: Array.isArray(data) ? data : [],
        isLoadingCategories: false,
      });
    } catch (err) {
      console.error('[useTicketStore] fetchClientCategories error:', err);
      set({
        error:
          err.response?.data?.error?.message ||
          err.response?.data?.message ||
          'Failed to load ticket categories.',
        isLoadingCategories: false,
      });
    }
  },

  /**
   * Fetches tickets submitted by the authenticated Client Admin.
   *
   * @param {Object} params - { status, priority, search, page, limit }
   */
  fetchClientTickets: async (params = {}) => {
    set({ isLoading: true, error: null });
    try {
      const response = await ticketService.getClientTickets(params);
      const tickets = Array.isArray(response?.tickets)
        ? response.tickets
        : Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response)
        ? response
        : [];

      const total =
        typeof response?.pagination?.total === 'number'
          ? response.pagination.total
          : typeof response?.total === 'number'
          ? response.total
          : tickets.length;
      const limit = Number(params.limit) || Number(response?.pagination?.limit) || 20;
      const page = Number(params.page) || Number(response?.pagination?.page) || 1;

      const pagination = response?.pagination || {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      };

      set({
        clientTickets: tickets,
        clientPagination: pagination,
        clientStats: response?.stats || null,
        isLoading: false,
      });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to load support tickets.';
      set({ error: message, isLoading: false });
    }
  },

  /**
   * Submits a new support ticket.
   *
   * @param {Object} payload - { subject, category_id, sub_category_id, description, attachments }
   * @returns {Promise<Object>} Created ticket record
   */
  createTicket: async (payload) => {
    set({ isSubmitting: true, error: null, fieldErrors: {} });
    try {
      const created = await ticketService.createClientTicket(payload);

      set((state) => ({
        clientTickets: [created, ...state.clientTickets],
        clientPagination: {
          ...state.clientPagination,
          total: Number(state.clientPagination.total || 0) + 1,
        },
        isSubmitting: false,
      }));

      return created;
    } catch (err) {
      const resp = err.response?.data;
      const message =
        resp?.error?.message ||
        resp?.message ||
        err.message ||
        'Failed to submit support ticket.';

      const fieldErrors = {};
      if (Array.isArray(resp?.error?.details)) {
        resp.error.details.forEach((d) => {
          const field = d.path?.[0] || 'general';
          fieldErrors[field] = d.message;
        });
      }

      set({
        error: message,
        fieldErrors,
        isSubmitting: false,
      });

      throw err;
    }
  },

  /**
   * Loads complete ticket details for Client Admin view.
   *
   * @param {string} ticketId
   */
  fetchClientTicketDetail: async (ticketId) => {
    set({ isLoadingTicket: true, error: null });
    try {
      const ticket = await ticketService.getClientTicketById(ticketId);
      set({ activeTicket: ticket, isLoadingTicket: false });
      return ticket;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to load ticket details.';
      set({ error: message, isLoadingTicket: false });
      throw err;
    }
  },

  // ── Super Admin (Platform) Actions ─────────────────────────────────────────

  /**
   * Fetches platform-wide tickets across all client organizations.
   *
   * @param {Object} params - { tenant_id, department_id, priority, status, search, page, limit }
   */
  fetchPlatformTickets: async (params = {}) => {
    set({ isLoading: true, error: null });
    try {
      const response = await ticketService.getSuperAdminTickets(params);
      const tickets = Array.isArray(response?.tickets)
        ? response.tickets
        : Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response)
        ? response
        : [];

      const total =
        typeof response?.pagination?.total === 'number'
          ? response.pagination.total
          : typeof response?.total === 'number'
          ? response.total
          : tickets.length;
      const limit = Number(params.limit) || Number(response?.pagination?.limit) || 20;
      const page = Number(params.page) || Number(response?.pagination?.page) || 1;

      const pagination = response?.pagination || {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      };

      set({
        platformTickets: tickets,
        platformPagination: pagination,
        platformStats: response?.stats || null,
        isLoading: false,
      });
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to load platform tickets.';
      set({ error: message, isLoading: false });
    }
  },

  /**
   * Loads complete ticket details for Super Admin review.
   *
   * @param {string} ticketId
   */
  fetchPlatformTicketDetail: async (ticketId) => {
    set({ isLoadingTicket: true, error: null });
    try {
      const ticket = await ticketService.getSuperAdminTicketById(ticketId);
      set({ activeTicket: ticket, isLoadingTicket: false });
      return ticket;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to load platform ticket details.';
      set({ error: message, isLoadingTicket: false });
      throw err;
    }
  },

  /**
   * Classifies an unclassified ticket ("Needs Review").
   *
   * @param {string} ticketId
   * @param {Object} payload - { category_id, sub_category_id }
   */
  classifyTicket: async (ticketId, payload) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await ticketService.classifyTicket(ticketId, payload);

      set((state) => ({
        platformTickets: state.platformTickets.map((t) =>
          t.ticket_id === ticketId ? { ...t, ...updated } : t
        ),
        activeTicket:
          state.activeTicket?.ticket_id === ticketId
            ? { ...state.activeTicket, ...updated }
            : state.activeTicket,
        isSubmitting: false,
      }));

      return updated;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to classify ticket.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },

  // ── Assignment Actions ──────────────────────────────────────────────────────
  assignableMembers: [],
  isLoadingMembers: false,

  /**
   * Fetches assignable department members and live workloads for a ticket.
   */
  fetchAssignableMembers: async (ticketId) => {
    set({ isLoadingMembers: true, error: null });
    try {
      const members = await ticketService.getAssignableMembers(ticketId);
      set({
        assignableMembers: Array.isArray(members) ? members : [],
        isLoadingMembers: false,
      });
      return members;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to load department members.';
      set({ error: message, isLoadingMembers: false });
      throw err;
    }
  },

  /**
   * Manually assigns or reassigns a ticket.
   */
  assignTicket: async (ticketId, payload) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await ticketService.assignTicket(ticketId, payload);
      set((state) => ({
        platformTickets: state.platformTickets.map((t) =>
          t.ticket_id === ticketId ? { ...t, ...updated } : t
        ),
        activeTicket:
          state.activeTicket?.ticket_id === ticketId
            ? { ...state.activeTicket, ...updated }
            : state.activeTicket,
        isSubmitting: false,
      }));
      return updated;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to assign ticket.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },

  /**
   * Triggers automatic assignment retry for an unassigned ticket.
   */
  autoAssignTicket: async (ticketId) => {
    set({ isSubmitting: true, error: null });
    try {
      const response = await ticketService.autoAssignTicket(ticketId);
      const updated = response.data;
      if (updated) {
        set((state) => ({
          platformTickets: state.platformTickets.map((t) =>
            t.ticket_id === ticketId ? { ...t, ...updated } : t
          ),
          activeTicket:
            state.activeTicket?.ticket_id === ticketId
              ? { ...state.activeTicket, ...updated }
              : state.activeTicket,
          isSubmitting: false,
        }));
      } else {
        set({ isSubmitting: false });
      }
      return response;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Auto-assignment failed.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },

  // ── Status Lifecycle & Conversation Actions ────────────────────────────────

  /**
   * Updates platform ticket status (e.g. IN_PROGRESS, PENDING_CLIENT, RESOLVED, CLOSED).
   */
  updatePlatformTicketStatus: async (ticketId, payload) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await ticketService.updatePlatformTicketStatus(ticketId, payload);
      set((state) => ({
        platformTickets: state.platformTickets.map((t) =>
          t.ticket_id === ticketId ? { ...t, ...updated } : t
        ),
        activeTicket:
          state.activeTicket?.ticket_id === ticketId
            ? { ...state.activeTicket, ...updated }
            : state.activeTicket,
        isSubmitting: false,
      }));
      return updated;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to update ticket status.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },

  /**
   * Posts a public reply or internal staff note to a platform ticket.
   */
  postPlatformMessage: async (ticketId, payload) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await ticketService.postPlatformMessage(ticketId, payload);
      set((state) => ({
        platformTickets: state.platformTickets.map((t) =>
          t.ticket_id === ticketId ? { ...t, ...updated } : t
        ),
        activeTicket:
          state.activeTicket?.ticket_id === ticketId
            ? { ...state.activeTicket, ...updated }
            : state.activeTicket,
        isSubmitting: false,
      }));
      return updated;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to post message.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },

  /**
   * Closes a resolved ticket as Client Admin.
   */
  closeClientTicket: async (ticketId) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await ticketService.closeClientTicket(ticketId);
      set((state) => ({
        clientTickets: state.clientTickets.map((t) =>
          t.ticket_id === ticketId ? { ...t, ...updated } : t
        ),
        activeTicket:
          state.activeTicket?.ticket_id === ticketId
            ? { ...state.activeTicket, ...updated }
            : state.activeTicket,
        isSubmitting: false,
      }));
      return updated;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to close ticket.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },

  /**
   * Reopens a resolved ticket as Client Admin.
   */
  reopenClientTicket: async (ticketId, reason) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await ticketService.reopenClientTicket(ticketId, reason);
      set((state) => ({
        clientTickets: state.clientTickets.map((t) =>
          t.ticket_id === ticketId ? { ...t, ...updated } : t
        ),
        activeTicket:
          state.activeTicket?.ticket_id === ticketId
            ? { ...state.activeTicket, ...updated }
            : state.activeTicket,
        isSubmitting: false,
      }));
      return updated;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to reopen ticket.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },

  /**
   * Posts a client reply to the ticket thread.
   */
  postClientReply: async (ticketId, payload) => {
    set({ isSubmitting: true, error: null });
    try {
      const updated = await ticketService.postClientReply(ticketId, payload);
      set((state) => ({
        clientTickets: state.clientTickets.map((t) =>
          t.ticket_id === ticketId ? { ...t, ...updated } : t
        ),
        activeTicket:
          state.activeTicket?.ticket_id === ticketId
            ? { ...state.activeTicket, ...updated }
            : state.activeTicket,
        isSubmitting: false,
      }));
      return updated;
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to send reply.';
      set({ error: message, isSubmitting: false });
      throw err;
    }
  },
}));

export default useTicketStore;
