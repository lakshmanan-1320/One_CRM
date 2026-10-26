/**
 * backend/src/realtime/socket.js
 *
 * Socket.IO server initialization and lifecycle management.
 * Attaches to Node.js HTTP server.
 * Handles client connections, room assignment, and graceful shutdown.
 */

const { Server } = require('socket.io');
const { socketAuthMiddleware } = require('./socket.auth');
const { getPlatformUserRoom, getSuperAdminRoom, getTenantUserRoom, getTicketRoom } = require('./socket.rooms');
const socketEmitter = require('./socket.emitter');
const masterDb = require('../infrastructure/masterDb');
const { canAccessTicket } = require('../modules/tickets/ticketAccess');

let io = null;

function initSocketServer(httpServer) {
  if (io) {
    return io;
  }

  io = new Server(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 25000,
  });

  // Attach pure emitter reference
  socketEmitter.setIO(io);

  // Authenticate every socket connection
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    const user = socket.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    // ── Server-controlled room assignment ─────────────────────────────────────
    if (user.type === 'platform_user') {
      const userRoom = getPlatformUserRoom(user.platformUserId);
      socket.join(userRoom);

      // Server decides if user is Super Admin — client cannot request this room
      if (user.role === 'super_admin') {
        socket.join(getSuperAdminRoom());
      }

      console.log(
        `[realtime] Platform user connected: ${user.name} (${user.platformUserId}) [role: ${user.role}] -> socket ${socket.id}`
      );
    } else if (user.type === 'tenant_user') {
      const tenantUserRoom = getTenantUserRoom(user.tenantId, user.userId);
      socket.join(tenantUserRoom);

      console.log(
        `[realtime] Tenant user connected: ${user.name} (${user.userId}) [tenant: ${user.tenantId}] -> socket ${socket.id}`
      );
    }

    // ── Secure Ticket Chat Room Subscription ──────────────────────────────────
    socket.on('ticket:join', async (payload, callback) => {
      try {
        const ticketId = payload?.ticketId || payload?.ticket_id;
        if (!ticketId) {
          if (typeof callback === 'function') callback({ error: 'TICKET_ID_REQUIRED' });
          return;
        }

        // Validate Access Permissions
        if (user.type === 'tenant_user') {
          const check = await masterDb.query(
            `SELECT 1 FROM platform_tickets WHERE ticket_id = $1 AND tenant_id = $2`,
            [ticketId, user.tenantId]
          );
          if (check.rowCount === 0) {
            console.warn(`[realtime] Unauthorized ticket:join attempt by tenant user ${user.userId} for ticket ${ticketId}`);
            if (typeof callback === 'function') callback({ error: 'UNAUTHORIZED_TICKET_ACCESS' });
            return;
          }
        } else if (user.type === 'platform_user') {
          if (user.role !== 'super_admin') {
            // Same department-based rule as the ticket API.
            const ticketRow = (await masterDb.query(
              'SELECT department_id, assigned_to, escalated_to_manager_id, needs_triage FROM platform_tickets WHERE ticket_id = $1',
              [ticketId]
            )).rows[0];
            const allowed = await canAccessTicket(
              { type: 'platform', platformUserId: user.platformUserId, user: { role: user.role, is_supervisory: user.is_supervisory === true } },
              ticketRow
            );
            if (!allowed) {
              console.warn(`[realtime] Unauthorized ticket:join attempt by platform user ${user.platformUserId} for ticket ${ticketId}`);
              if (typeof callback === 'function') callback({ error: 'UNAUTHORIZED_TICKET_ACCESS' });
              return;
            }
          }
        }

        const room = getTicketRoom(ticketId);
        socket.join(room);
        console.log(`[realtime] User ${user.name} (${user.type}) joined ticket room ${room}`);
        if (typeof callback === 'function') callback({ success: true, ticketId, room });
      } catch (err) {
        console.error('[realtime] ticket:join error:', err.message);
        if (typeof callback === 'function') callback({ error: 'JOIN_FAILED' });
      }
    });

    socket.on('ticket:leave', (payload) => {
      const ticketId = payload?.ticketId || payload?.ticket_id;
      if (ticketId) {
        const room = getTicketRoom(ticketId);
        socket.leave(room);
        console.log(`[realtime] User ${user.name} left ticket room ${room}`);
      }
    });

    socket.on('ticket:typing', (payload) => {
      const ticketId = payload?.ticketId || payload?.ticket_id;
      if (ticketId) {
        socket.to(getTicketRoom(ticketId)).emit('ticket:typing', {
          ticket_id: ticketId,
          is_typing: Boolean(payload?.isTyping ?? payload?.is_typing),
          sender_name: user.name,
          sender_type: user.type,
        });
      }
    });

    socket.on('disconnect', (reason) => {
      console.log(`[realtime] Socket disconnected: ${socket.id} (${reason})`);
    });
  });

  console.log('[realtime] Socket.IO server initialized successfully.');
  return io;
}

function closeSocketServer() {
  if (io) {
    io.close();
    io = null;
    socketEmitter.setIO(null);
    console.log('[realtime] Socket.IO server closed.');
  }
}

module.exports = {
  initSocketServer,
  closeSocketServer,
  getIO: () => io,
};
