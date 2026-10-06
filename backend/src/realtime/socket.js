/**
 * backend/src/realtime/socket.js
 *
 * Socket.IO server initialization and lifecycle management.
 * Attaches to Node.js HTTP server.
 * Handles client connections, room assignment, and graceful shutdown.
 */

const { Server } = require('socket.io');
const { socketAuthMiddleware } = require('./socket.auth');
const { getPlatformUserRoom, getSuperAdminRoom, getTenantUserRoom } = require('./socket.rooms');
const socketEmitter = require('./socket.emitter');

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
