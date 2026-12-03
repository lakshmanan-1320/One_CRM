const http = require('http');
const app = require('./app');
const { port } = require('../config/env');
const { gracefulShutdown } = require('./infrastructure/tenant/TenantConnectionManager');
const masterDb = require('./infrastructure/masterDb');
const { initSocketServer, closeSocketServer } = require('./realtime/socket');
const { startConcernQueueCron, stopConcernQueueCron } = require('./modules/tickets/concernQueue.cron');
const { startSlaMonitorCron, stopSlaMonitorCron } = require('./modules/tickets/slaMonitor.cron');
const { startShiftHandoverCron, stopShiftHandoverCron } = require('./modules/tickets/shiftHandover.cron');
const { startShiftRotationCron, stopShiftRotationCron } = require('./modules/platform/shifts/shiftRotation.cron');
const { startEmailWorker, stopEmailWorker } = require('./modules/email/email.worker');
const { loadEmailSettings, startEmailSettingsRefresh, stopEmailSettingsRefresh } = require('./modules/email/emailSettings.store');
const { startSmsWorker, stopSmsWorker } = require('./modules/sms');
const { startCallingWorker, stopCallingWorker } = require('./modules/calling');
<<<<<<< Updated upstream
const { startReferralAlertsCron, stopReferralAlertsCron } = require('./modules/industry/healthcareReferrals');
=======
const healthcareAppointmentWhatsapp = require('./modules/industry/healthcareAppointmentWhatsapp');
>>>>>>> Stashed changes

const server = http.createServer(app);
initSocketServer(server);

// Start background workers (every 60s)
startConcernQueueCron(60000);
startSlaMonitorCron(60000);
startShiftHandoverCron(60000);
startShiftRotationCron(15 * 60000); // weekly rotation: checked every 15 min
// Ticket email outbox delivery. Settings saved in System Settings → Email are
// loaded first (falling back to .env) and refreshed periodically.
loadEmailSettings().finally(() => {
  startEmailWorker();
  startEmailSettingsRefresh(30000);
});
// SMS outbox delivery + delivery-status sync.
startSmsWorker();
// Call recording downloads (TCN).
startCallingWorker();
<<<<<<< Updated upstream
// Referral first-contact alerts + eye camp day-before reminders.
startReferralAlertsCron(30 * 60000);
=======
healthcareAppointmentWhatsapp.start();
>>>>>>> Stashed changes

server.listen(port, () => {
  console.log(`[server] Unified-CRM backend running on http://localhost:${port}`);
  console.log(`[server] Environment: ${process.env.NODE_ENV || 'development'}`);
});

// ── Graceful Shutdown ─────────────────────────────────────────────────────────
async function shutdown(signal) {
  console.log(`\n[server] Received ${signal} — shutting down gracefully...`);
  stopConcernQueueCron();
  stopSlaMonitorCron();
  stopShiftHandoverCron();
  stopShiftRotationCron();
  stopEmailWorker();
  stopEmailSettingsRefresh();
  stopSmsWorker();
  stopCallingWorker();
<<<<<<< Updated upstream
  stopReferralAlertsCron();
=======
  healthcareAppointmentWhatsapp.stop();
>>>>>>> Stashed changes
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
