/**
 * frontend/src/features/chat/store/useSupportChatStore.js
 *
 * Dedicated Zustand store for Interactive Support Chat & Global Floating Widget.
 * Handles real-time messaging, optimistic updates, delivery/read confirmations,
 * widget minimize/expand lifecycles, and unread counts.
 */

import { create } from 'zustand';
import ticketService from '../../tickets/services/ticketService';
import {
  joinTicketRoom,
  leaveTicketRoom,
  subscribeTicketMessages,
  subscribeTicketRead,
  subscribeTicketTyping,
  emitTicketTyping,
} from '../../../realtime/socketClient';
import { playNotificationSound } from '../../../utils/soundNotification';

/**
 * The client's original request (description + files attached when the ticket
 * was submitted) shown as the first chat bubble, so submission attachments live
 * in the conversation instead of the ticket details.
 */
function withOpeningMessage(ticket, messages) {
  const list = Array.isArray(messages) ? messages : [];
  const files = Array.isArray(ticket?.attachments) ? ticket.attachments : [];
  if (!ticket || (!files.length && !ticket.description)) return list;
  const opening = {
    message_id: `opening-${ticket.ticket_id}`,
    ticket_id: ticket.ticket_id,
    sender_type: 'client_user',
    sender_name: ticket.requester_name || 'Client',
    message: ticket.description || '',
    attachments: files,
    created_at: ticket.created_at,
    read_at: ticket.created_at,
    is_opening_request: true,
  };
  return [opening, ...list.filter((m) => m.message_id !== opening.message_id)];
}

export const useSupportChatStore = create((set, get) => ({
  // ── State ─────────────────────────────────────────────────────────────────
  widgetState: 'closed', // 'closed' | 'minimized' | 'expanded'
  activeTicketId: null,
  activeTicket: null,
  messages: [],
  unreadCounts: {}, // { [ticketId]: number }
  lastUnreadTicketId: null, // ticket of the most recent unread reply (closed-widget bubble opens it)
  typingStatus: {}, // { [ticketId]: { isTyping: boolean, senderName: string } }
  isLoading: false,
  isSending: false,
  error: null,
  isTenantContext: true,

  // ── Subscriptions Setup Flag ──────────────────────────────────────────────
  _hasBoundSocket: false,

  // ── Actions ───────────────────────────────────────────────────────────────

  /**
   * Initializes global Socket.IO chat listener bindings once.
   */
  initChatSocket: (isTenant = true) => {
    if (get()._hasBoundSocket) return;
    set({ _hasBoundSocket: true, isTenantContext: isTenant });

    subscribeTicketMessages((data) => {
      get().handleIncomingMessage(data);
    });

    subscribeTicketRead((data) => {
      get().handleIncomingRead(data);
    });

    subscribeTicketTyping((data) => {
      get().handleIncomingTyping(data);
    });
  },

  /**
   * Opens chat for a specific ticket (in floating widget or full view).
   */
  openChat: async (ticketId, isTenant = true) => {
    if (!ticketId) return;
    const prevId = get().activeTicketId;

    if (prevId && prevId !== ticketId) {
      leaveTicketRoom(prevId);
    }

    set({
      activeTicketId: ticketId,
      widgetState: 'expanded',
      isLoading: true,
      error: null,
      isTenantContext: isTenant,
    });

    // Join secure socket room
    joinTicketRoom(ticketId);

    try {
      // Fetch full ticket details and conversation thread
      const ticket = isTenant
        ? await ticketService.getClientTicketById(ticketId)
        : await ticketService.getSuperAdminTicketById(ticketId);

      set((state) => ({
        activeTicket: ticket,
        messages: withOpeningMessage(ticket, ticket.messages),
        unreadCounts: {
          ...state.unreadCounts,
          [ticketId]: 0,
        },
        isLoading: false,
      }));

      // Mark messages as read on backend
      ticketService.markTicketAsRead(ticketId, isTenant).catch(() => {});
    } catch (err) {
      console.error('[useSupportChatStore] openChat error:', err);
      set({
        isLoading: false,
        error: err.response?.data?.message || 'Failed to load ticket conversation.',
      });
    }
  },

  /**
   * Minimizes the floating widget into a compact corner badge.
   * Conversation history remains completely intact in memory.
   */
  minimizeWidget: () => {
    set({ widgetState: 'minimized' });
  },

  /**
   * Restores the floating widget back to expanded view.
   */
  restoreWidget: () => {
    const { activeTicketId, isTenantContext } = get();
    set({ widgetState: 'expanded' });

    if (activeTicketId) {
      // Reset unread count and confirm read on backend
      set((state) => ({
        unreadCounts: { ...state.unreadCounts, [activeTicketId]: 0 },
      }));
      ticketService.markTicketAsRead(activeTicketId, isTenantContext).catch(() => {});
    }
  },

  /**
   * Closes the floating widget.
   */
  closeWidget: () => {
    set({ widgetState: 'closed' });
  },

  /**
   * Sends a message in the active ticket thread.
   */
  sendMessage: async (ticketId, { message, attachments = [] }, isTenant = null) => {
    if (!ticketId || (!message?.trim() && (!attachments || attachments.length === 0))) {
      return;
    }

    const state = get();
    const effectiveIsTenant =
      typeof isTenant === 'boolean'
        ? isTenant
        : typeof state.isTenantContext === 'boolean'
          ? state.isTenantContext
          : true;

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const optimisticMessage = {
      message_id: tempId,
      ticket_id: ticketId,
      sender_type: effectiveIsTenant ? 'client_user' : 'platform_user',
      sender_name: 'You',
      message: message.trim(),
      created_at: new Date().toISOString(),
      read_at: null,
      status: 'sending',
      attachments: (attachments || []).map((att) => ({
        attachment_id: `temp-att-${Date.now()}`,
        file_name: att.file_name,
        file_size: att.file_size,
        file_type: att.file_type,
      })),
    };

    // Optimistically append message
    set((s) => ({
      messages: [...s.messages, optimisticMessage],
      isSending: true,
      error: null,
    }));

    try {
      const payload = {
        message: message.trim(),
        attachments,
      };

      const updatedTicket = effectiveIsTenant
        ? await ticketService.postClientReply(ticketId, payload)
        : await ticketService.postPlatformMessage(ticketId, payload);

      // Reconcile optimistic message with persisted server data
      set((state) => {
        const serverMessages = Array.isArray(updatedTicket.messages)
          ? withOpeningMessage({ ...state.activeTicket, ...updatedTicket }, updatedTicket.messages)
          : state.messages.map((m) =>
              m.message_id === tempId ? { ...m, status: 'delivered' } : m
            );

        return {
          activeTicket: { ...state.activeTicket, ...updatedTicket },
          messages: serverMessages,
          isSending: false,
        };
      });
    } catch (err) {
      console.error('[useSupportChatStore] sendMessage failed:', err);
      // Mark optimistic message as failed
      set((state) => ({
        messages: state.messages.map((m) =>
          m.message_id === tempId ? { ...m, status: 'error' } : m
        ),
        isSending: false,
        error: err.response?.data?.message || 'Failed to send message.',
      }));
      throw err;
    }
  },

  /**
   * Emits typing indicator to ticket room participants.
   */
  sendTypingStatus: (ticketId, isTyping) => {
    emitTicketTyping(ticketId, isTyping);
  },

  /**
   * Handles incoming message broadcast from Socket.IO.
   * Requirement 6: Incoming messages MUST NOT unexpectedly open or expand the widget!
   */
  handleIncomingMessage: (data) => {
    const { ticket_id, message, ticket_status } = data;
    const { activeTicketId, widgetState, isTenantContext } = get();

    // Play chime when counterpart sends a message and chat is not active/focused
    const isCounterpart = isTenantContext
      ? message?.sender_type !== 'client_user'
      : message?.sender_type !== 'platform_user';
    if (isCounterpart && (ticket_id !== activeTicketId || widgetState !== 'expanded')) {
      playNotificationSound();
    }

    if (ticket_id === activeTicketId) {
      set((state) => {
        // Prevent duplicate appending
        const exists = state.messages.some((m) => m.message_id === message.message_id);
        const newMessages = exists ? state.messages : [...state.messages, message];

        // Update activeTicket status if transitioned
        const updatedTicket = state.activeTicket
          ? {
              ...state.activeTicket,
              status: ticket_status || state.activeTicket.status,
            }
          : state.activeTicket;

        // If widget is currently open/expanded, immediately mark as read
        const isFocused = widgetState === 'expanded';
        if (isFocused) {
          ticketService.markTicketAsRead(ticket_id, isTenantContext).catch(() => {});
        }

        return {
          messages: newMessages,
          activeTicket: updatedTicket,
          unreadCounts: isFocused || !isCounterpart
            ? { ...state.unreadCounts, [ticket_id]: isFocused ? 0 : state.unreadCounts[ticket_id] || 0 }
            : {
                ...state.unreadCounts,
                [ticket_id]: (state.unreadCounts[ticket_id] || 0) + 1,
              },
          lastUnreadTicketId: !isFocused && isCounterpart ? ticket_id : state.lastUnreadTicketId,
        };
      });
    } else {
      // Message belongs to another ticket: increment badge count only (the other side's messages)
      if (!isCounterpart) return;
      set((state) => ({
        unreadCounts: {
          ...state.unreadCounts,
          [ticket_id]: (state.unreadCounts[ticket_id] || 0) + 1,
        },
        lastUnreadTicketId: ticket_id,
      }));
    }
  },

  /**
   * Handles read receipt event broadcast from Socket.IO.
   */
  handleIncomingRead: (data) => {
    const { ticket_id, message_ids, read_at } = data;
    const { activeTicketId } = get();

    if (ticket_id === activeTicketId) {
      set((state) => ({
        messages: state.messages.map((m) => {
          if (!message_ids || message_ids.includes(m.message_id)) {
            return { ...m, read_at: read_at || new Date().toISOString() };
          }
          return m;
        }),
      }));
    }
  },

  /**
   * Handles typing indicator broadcast from counterpart.
   */
  handleIncomingTyping: (data) => {
    const { ticket_id, is_typing, sender_name } = data;
    set((state) => ({
      typingStatus: {
        ...state.typingStatus,
        [ticket_id]: {
          isTyping: Boolean(is_typing),
          senderName: sender_name || 'Agent',
        },
      },
    }));
  },

  /**
   * Bulk initializes unread counts from ticket list API response.
   */
  setInitialUnreadCounts: (countsMap) => {
    if (!countsMap || typeof countsMap !== 'object') return;
    set((state) => ({
      unreadCounts: {
        ...state.unreadCounts,
        ...countsMap,
      },
    }));
  },

  /**
   * Increments unread count for a ticket by 1 (e.g. on new message notification).
   */
  incrementUnread: (ticketId) => {
    if (!ticketId) return;
    // The open ticket's room already delivers its messages live (counted in handleIncomingMessage).
    if (ticketId === get().activeTicketId) return;
    set((state) => ({
      unreadCounts: {
        ...state.unreadCounts,
        [ticketId]: (state.unreadCounts[ticketId] || 0) + 1,
      },
      lastUnreadTicketId: ticketId,
    }));
  },

  /**
   * Clears errors.
   */
  clearError: () => set({ error: null }),
}));

export default useSupportChatStore;
