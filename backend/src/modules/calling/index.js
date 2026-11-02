const { setupRouter, workspaceRouter, publicRouter } = require('./calling.routes');
const callingService = require('./calling.service');
const { startCallingWorker, stopCallingWorker } = require('./calling.worker');

module.exports = {
  setupRouter,
  workspaceRouter,
  publicRouter,
  callingService,
  startCallingWorker,
  stopCallingWorker,
};
