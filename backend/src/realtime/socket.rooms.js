/**
 * backend/src/realtime/socket.rooms.js
 *
 * User and tenant room naming conventions for targeted Socket.IO emissions.
 */

function getPlatformUserRoom(platformUserId) {
  return `platform:user:${platformUserId}`;
}

function getSuperAdminRoom() {
  return 'platform:super_admin';
}

function getTenantUserRoom(tenantId, userId) {
  return `tenant:${tenantId}:user:${userId}`;
}

function getTicketRoom(ticketId) {
  return `ticket:${ticketId}`;
}

module.exports = {
  getPlatformUserRoom,
  getSuperAdminRoom,
  getTenantUserRoom,
  getTicketRoom,
};
