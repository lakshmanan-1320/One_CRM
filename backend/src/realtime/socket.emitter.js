/**
 * backend/src/realtime/socket.emitter.js
 *
 * Pure transport helper for Socket.IO emissions.
 * Contains ZERO business logic or database queries.
 * Simply routes pre-constructed events to designated rooms.
 */

let ioInstance = null;

function setIO(io) {
  ioInstance = io;
}

function getIO() {
  return ioInstance;
}

/**
 * Emits an event to a specific Socket.IO room.
 *
 * @param {string} room - Target room name
 * @param {string} eventName - Standardized event name
 * @param {object} payload - Event payload
 * @returns {boolean} True if emitted, false if socket server not initialized
 */
function emitToRoom(room, eventName, payload) {
  if (!ioInstance) {
    return false;
  }
  ioInstance.to(room).emit(eventName, payload);
  return true;
}

/**
 * Emits an event to multiple Socket.IO rooms.
 *
 * @param {string[]} rooms - Target room names
 * @param {string} eventName - Standardized event name
 * @param {object} payload - Event payload
 */
function emitToRooms(rooms, eventName, payload) {
  if (!ioInstance || !Array.isArray(rooms)) {
    return false;
  }
  rooms.forEach((room) => {
    ioInstance.to(room).emit(eventName, payload);
  });
  return true;
}

module.exports = {
  setIO,
  getIO,
  emitToRoom,
  emitToRooms,
};
