/**
 * frontend/src/realtime/socketClient.js
 *
 * Socket.IO client singleton for enterprise real-time event delivery.
 * Authenticates with active JWT. Automatically handles reconnects.
 */

import { io } from 'socket.io-client';

let socketInstance = null;
let currentToken = null;

function getSocketUrl() {
  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  return apiBase.replace(/\/api\/?$/, '');
}

/**
 * Initializes or re-authenticates the Socket.IO client connection.
 *
 * @param {string} token - Active JWT access token
 * @param {object} callbacks - Event handlers for notifications
 * @returns {object} Socket.IO instance
 */
export function initSocketClient(token, callbacks = {}) {
  // No realtime server in UI-only mock mode.
  if (!token || import.meta.env.VITE_MOCK_API === 'true') {
    disconnectSocketClient();
    return null;
  }

  // If already connected with identical token, just update callbacks
  if (socketInstance && currentToken === token && socketInstance.connected) {
    return socketInstance;
  }

  // If token changed or re-initializing, clean up previous connection
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  currentToken = token;
  const socketUrl = getSocketUrl();

  socketInstance = io(socketUrl, {
    auth: {
      token,
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 10000,
  });

  socketInstance.on('connect', () => {
    console.log('[realtime] Socket.IO connected successfully (ID:', socketInstance.id, ')');
    if (typeof callbacks.onConnect === 'function') {
      callbacks.onConnect();
    }
  });

  socketInstance.on('disconnect', (reason) => {
    console.log('[realtime] Socket.IO disconnected:', reason);
    if (typeof callbacks.onDisconnect === 'function') {
      callbacks.onDisconnect(reason);
    }
  });

  socketInstance.on('connect_error', (err) => {
    console.warn('[realtime] Socket.IO connection error:', err.message);
  });

  socketInstance.on('notification:new', (notification) => {
    console.log('[realtime] Received notification:new ->', notification.title);
    if (typeof callbacks.onNewNotification === 'function') {
      callbacks.onNewNotification(notification);
    }
  });

  socketInstance.on('notification:read', (data) => {
    if (typeof callbacks.onNotificationRead === 'function') {
      callbacks.onNotificationRead(data);
    }
  });

  socketInstance.on('notification:read_all', (data) => {
    if (typeof callbacks.onNotificationReadAll === 'function') {
      callbacks.onNotificationReadAll(data);
    }
  });

  // Ticket Chat Real-Time Event Listeners
  socketInstance.on('ticket:message:new', (data) => {
    console.log('[realtime] Received ticket:message:new ->', data.ticket_id);
    if (typeof callbacks.onTicketMessageNew === 'function') {
      callbacks.onTicketMessageNew(data);
    }
    listeners.message.forEach((fn) => {
      try { fn(data); } catch (e) { console.error(e); }
    });
  });

  socketInstance.on('ticket:message:read', (data) => {
    console.log('[realtime] Received ticket:message:read ->', data.ticket_id);
    if (typeof callbacks.onTicketMessageRead === 'function') {
      callbacks.onTicketMessageRead(data);
    }
    listeners.read.forEach((fn) => {
      try { fn(data); } catch (e) { console.error(e); }
    });
  });

  socketInstance.on('ticket:typing', (data) => {
    if (typeof callbacks.onTicketTyping === 'function') {
      callbacks.onTicketTyping(data);
    }
    listeners.typing.forEach((fn) => {
      try { fn(data); } catch (e) { console.error(e); }
    });
  });

  // SMS delivery updates for messages the current user sent.
  socketInstance.on('sms:status', (data) => {
    listeners.sms.forEach((fn) => {
      try { fn(data); } catch (e) { console.error(e); }
    });
  });

  return socketInstance;
}

const listeners = {
  message: new Set(),
  read: new Set(),
  typing: new Set(),
  sms: new Set(),
};

export function subscribeSmsStatus(fn) {
  listeners.sms.add(fn);
  return () => listeners.sms.delete(fn);
}

export function subscribeTicketMessages(fn) {
  listeners.message.add(fn);
  return () => listeners.message.delete(fn);
}

export function subscribeTicketRead(fn) {
  listeners.read.add(fn);
  return () => listeners.read.delete(fn);
}

export function subscribeTicketTyping(fn) {
  listeners.typing.add(fn);
  return () => listeners.typing.delete(fn);
}

export function joinTicketRoom(ticketId, callback) {
  if (socketInstance && socketInstance.connected) {
    socketInstance.emit('ticket:join', { ticketId }, (res) => {
      if (typeof callback === 'function') callback(res);
    });
  }
}

export function leaveTicketRoom(ticketId) {
  if (socketInstance && socketInstance.connected) {
    socketInstance.emit('ticket:leave', { ticketId });
  }
}

export function emitTicketTyping(ticketId, isTyping) {
  if (socketInstance && socketInstance.connected) {
    socketInstance.emit('ticket:typing', { ticketId, isTyping });
  }
}

export function disconnectSocketClient() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  currentToken = null;
}

export function getSocket() {
  return socketInstance;
}
