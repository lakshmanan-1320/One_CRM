/**
 * frontend/src/store/useNotificationStore.js
 *
 * Enterprise state store for In-App Notifications.
 * Synchronizes PostgreSQL persistence with Socket.IO real-time events.
 */

import React from 'react';
import { create } from 'zustand';
import { toast } from 'react-toastify';
import { axiosClient } from '../api/axiosClient';
import { ENDPOINTS } from '../api/endpoints';
import { initSocketClient, disconnectSocketClient } from '../realtime/socketClient';
import { playNotificationSound } from '../utils/soundNotification';
import { useTicketStore } from '../features/tickets/store/useTicketStore';
import { useSupportChatStore } from '../features/chat/store/useSupportChatStore';

export const useNotificationStore = create((set, get) => ({
  notifications: [],
  unreadCount: 0,
  isLoading: false,
  isOpen: false,
  activeFilter: 'all', // 'all' | 'unread'

  setIsOpen: (isOpen) => set({ isOpen }),
  setActiveFilter: (filter) => set({ activeFilter: filter }),

  /**
   * Fetches latest notification history from REST API (persistent source of truth).
   */
  fetchNotifications: async (unreadOnly = false) => {
    set({ isLoading: true });
    try {
      const res = await axiosClient.get(ENDPOINTS.NOTIFICATIONS.LIST, {
        params: {
          unread: unreadOnly,
          limit: 30,
        },
      });
      if (res.data?.success) {
        set({
          notifications: res.data.data || [],
          unreadCount: res.data.unreadCount ?? get().unreadCount,
          isLoading: false,
        });
      }
    } catch (err) {
      console.error('[useNotificationStore] Failed to fetch notifications:', err);
      set({ isLoading: false });
    }
  },

  /**
   * Fetches active unread count.
   */
  fetchUnreadCount: async () => {
    try {
      const res = await axiosClient.get(ENDPOINTS.NOTIFICATIONS.UNREAD_COUNT);
      if (res.data?.success) {
        set({ unreadCount: res.data.data?.unreadCount || 0 });
      }
    } catch (err) {
      console.error('[useNotificationStore] Failed to fetch unread count:', err);
    }
  },

  /**
   * Marks a single notification as read (optimistic + REST persistence).
   */
  markAsRead: async (notificationId) => {
    if (!notificationId) return;

    // Optimistic local update
    const previous = get().notifications;
    const target = previous.find((n) => n.notification_id === notificationId);
    if (!target || target.is_read) return;

    set({
      notifications: previous.map((n) =>
        n.notification_id === notificationId ? { ...n, is_read: true, read_at: new Date().toISOString() } : n
      ),
      unreadCount: Math.max(0, get().unreadCount - 1),
    });

    try {
      await axiosClient.patch(ENDPOINTS.NOTIFICATIONS.MARK_READ(notificationId));
    } catch (err) {
      console.error('[useNotificationStore] Failed to mark read on server:', err);
      // Revert on error
      set({ notifications: previous });
    }
  },

  /**
   * Marks all unread notifications as read.
   */
  markAllAsRead: async () => {
    const previous = get().notifications;
    const prevCount = get().unreadCount;

    set({
      notifications: previous.map((n) => ({ ...n, is_read: true, read_at: new Date().toISOString() })),
      unreadCount: 0,
    });

    try {
      await axiosClient.patch(ENDPOINTS.NOTIFICATIONS.MARK_ALL_READ);
    } catch (err) {
      console.error('[useNotificationStore] Failed to mark all read:', err);
      set({ notifications: previous, unreadCount: prevCount });
    }
  },

  /**
   * Handles incoming Socket.IO real-time notification event.
   */
  handleNewRealtimeNotification: (notification) => {
    if (!notification || !notification.notification_id) return;

    const currentList = get().notifications;
    // Deduplication check
    const exists = currentList.some((n) => n.notification_id === notification.notification_id);
    if (exists) return;

    set({
      notifications: [notification, ...currentList],
      unreadCount: get().unreadCount + 1,
    });

    // 1. Audible chime for non-ticket notifications only (ticket notifications are silent)
    const ticketId = notification.ticket_id;
    if (!ticketId) {
      playNotificationSound();
    }

    // 2. Synchronize ticket list and unread badge in stores
    if (ticketId) {
      if (notification.notification_type === 'TICKET_CLIENT_REPLIED') {
        useTicketStore.getState().updateTicketInList(ticketId, { status: 'IN_PROGRESS' });
      }
      // Only replies are unread chat messages (not assigned / reopened / resolved ...)
      const CHAT_REPLY_TYPES = ['TICKET_CLIENT_REPLIED', 'TICKET_AGENT_REPLIED', 'TICKET_WAITING_FOR_CLIENT'];
      if (CHAT_REPLY_TYPES.includes(notification.notification_type)) {
        useSupportChatStore.getState().incrementUnread(ticketId);
      }
    }

    // 3. Show high-priority Toast notification for employee awareness
    const title = notification.title || 'New Notification';
    const message = notification.message || '';
    const ticketNumber = notification.ticket_number;

    toast.info(
      React.createElement(
        'div',
        {
          id: `toast-notification-${notification.notification_id}`,
          style: { display: 'flex', flexDirection: 'column', gap: '3px', cursor: 'pointer' },
          onClick: () => {
            if (ticketId) {
              const isPlatform = !notification.tenant_id;
              const targetPath = isPlatform
                ? `/platform/tickets?openTicketId=${ticketId}`
                : `/support/tickets?openTicketId=${ticketId}`;
              window.location.href = targetPath;
            } else if (notification.action_url) {
              window.location.href = notification.action_url;
            }
          },
        },
        React.createElement(
          'div',
          { style: { fontWeight: 800, fontSize: '13px', color: '#0f172a' } },
          ticketNumber ? `[${ticketNumber}] ${title}` : title
        ),
        React.createElement(
          'div',
          { style: { fontSize: '12px', color: '#334155', lineHeight: '1.4' } },
          message
        )
      ),
      {
        position: 'top-right',
        autoClose: 6000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
      }
    );
  },

  /**
   * Connects Socket.IO client and binds real-time listeners with automatic REST catch-up.
   */
  connectRealtime: (token) => {
    if (!token) return;

    initSocketClient(token, {
      onConnect: () => {
        // Reconnect / initial connect catch-up: fetch latest unread count & notifications from REST
        get().fetchUnreadCount();
        get().fetchNotifications(get().activeFilter === 'unread');
      },
      onNewNotification: (notification) => {
        get().handleNewRealtimeNotification(notification);
      },
      onNotificationRead: ({ notificationId }) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.notification_id === notificationId ? { ...n, is_read: true } : n
          ),
          unreadCount: Math.max(0, state.unreadCount - 1),
        }));
      },
      onNotificationReadAll: () => {
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, is_read: true })),
          unreadCount: 0,
        }));
      },
    });
  },

  disconnectRealtime: () => {
    disconnectSocketClient();
  },
}));

export default useNotificationStore;
