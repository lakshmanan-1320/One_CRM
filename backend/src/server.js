const http = require('http');
const app = require('./app');
const { port } = require('../config/env');
const { gracefulShutdown } = require('./infrastructure/tenant/TenantConnectionManager');
const masterDb = require('./infrastructure/masterDb');
const { initSocketServer, closeSocketServer } = require('./realtime/socket');
const { startConcernQueueCron, stopConcernQueueCron } = require('./modules/tickets/concernQueue.cron');
const { startSlaMonitorCron, stopSlaMonitorCron } = require('./modules/tickets/slaMonitor.cron');

const server = http.createServer(app);
initSocketServer(server);

// Start background workers (every 60s)
startConcernQueueCron(60000);
startSlaMonitorCron(60000);

server.listen(port, () => {
  console.log(`[server] Unified-CRM backend running on http://localhost:${port}`);
  console.log(`[server] Environment: ${process.env.NODE_ENV || 'development'}`);
});

// ── Graceful Shutdown ─────────────────────────────────────────────────────────
async function shutdown(signal) {
  console.log(`\n[server] Received ${signal} — shutting down gracefully...`);
  stopConcernQueueCron();
  stopSlaMonitorCron();
  closeSocketServer();
  server.close(async () => {
    try {
      await gracefulShutdown();       // Close all tenant DB pools
      await masterDb.shutdown();      // Close master DB pool
      console.log('[server] All database connections closed. Exiting.');
      process.exit(0);
    } catch (err) {
      console.error('[server] Error during shutdown:', err.message);
      process.exit(1);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('uncaughtException', (err) => {
  console.error('[server] Uncaught exception:', err);
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled rejection:', reason);
  process.exit(1);
});
