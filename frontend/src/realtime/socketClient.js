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
  if (!token) {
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

  return socketInstance;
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
