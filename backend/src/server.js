require('../config/env'); // Validate env vars early
const app = require('./app');
const { port } = require('../config/env');
const { gracefulShutdown } = require('./infrastructure/tenant/TenantConnectionManager');
const masterDb = require('./infrastructure/masterDb');

const server = app.listen(port, () => {
  console.log(`[server] Unified-CRM backend running on http://localhost:${port}`);
  console.log(`[server] Environment: ${process.env.NODE_ENV || 'development'}`);
});

// ── Graceful Shutdown ─────────────────────────────────────────────────────────
async function shutdown(signal) {
  console.log(`\n[server] Received ${signal} — shutting down gracefully...`);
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
