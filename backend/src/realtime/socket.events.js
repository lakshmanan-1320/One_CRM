/**
 * backend/src/realtime/socket.events.js
 *
 * Centralized constant definitions for Socket.IO real-time events.
 */

module.exports = {
  NOTIFICATION_NEW: 'notification:new',
  NOTIFICATION_UNREAD_COUNT: 'notification:unread_count',
  NOTIFICATION_READ: 'notification:read',
  NOTIFICATION_READ_ALL: 'notification:read_all',

  // Ticket Chat Real-Time Events
  TICKET_MESSAGE_NEW: 'ticket:message:new',
  TICKET_MESSAGE_READ: 'ticket:message:read',
  TICKET_TYPING: 'ticket:typing',
};

