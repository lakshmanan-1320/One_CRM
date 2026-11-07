/**
 * backend/src/modules/crm/integrations/pollingScheduler.js
 *
 * Polling Scheduler for Scheduled Ingestion Providers (Release 2).
 *
 * Guarantees:
 *   - Uses SELECT ... FOR UPDATE SKIP LOCKED to guarantee no double-processing across workers.
 *   - Configurable poll intervals and exponential backoff on errors.
 *   - Dead-letter after MAX_FAILURES (flips status to error, logs event).
 *   - Advances cursors idempotently after successful batch processing.
 */

const crypto = require('crypto');
const integrationsRepo = require('../repositories/integrations.repository');
const providerRegistry = require('./providerRegistry');

const MAX_FAILURES = 10;
const BASE_BACKOFF_SECONDS = 60;
const MAX_BACKOFF_SECONDS = 86400; // 24 hours

function calculateBackoffSeconds(failures) {
  const exp = Math.min(failures, 8);
  const backoff = BASE_BACKOFF_SECONDS * Math.pow(2, exp);
  const jitter = Math.floor(Math.random() * 15);
  return Math.min(backoff + jitter, MAX_BACKOFF_SECONDS);
}

/**
 * Runs a single poll cycle for one tenant.
 * Uses SELECT ... FOR UPDATE SKIP LOCKED to claim the next eligible job atomically.
 */
async function runNextJobForTenant(tenantPool, tenantId, workerId = `worker_${process.pid}_${crypto.randomBytes(4).toString('hex')}`) {
  const client = await tenantPool.connect();
  let syncJob = null;

  try {
    await client.query('BEGIN');
    syncJob = await integrationsRepo.acquirePendingSyncJob(client, workerId, 60);

    if (!syncJob) {
      await client.query('COMMIT');
      return null; // No jobs ready
    }

    // Load integration details
    const { rows: intRows } = await client.query(
      'SELECT * FROM integrations WHERE integration_id = $1',
      [syncJob.integration_id]
    );
    const integration = intRows[0];

    if (!integration || !integration.is_active) {
      // Inactive integration, clear lock and postpone poll
      await integrationsRepo.completeSyncJob(client, syncJob.sync_id, {
        nextPollAt: new Date(Date.now() + 3600 * 1000),
        consecutiveFailures: 0,
        lastError: 'Integration inactive or deleted'
      });
      await client.query('COMMIT');
      return { syncId: syncJob.sync_id, status: 'skipped_inactive' };
    }

    // Check if provider is enabled
    const enabled = await providerRegistry.isProviderEnabled(integration.provider_code, tenantId);
    if (!enabled) {
      await integrationsRepo.completeSyncJob(client, syncJob.sync_id, {
        nextPollAt: new Date(Date.now() + 3600 * 1000),
        consecutiveFailures: 0,
        lastError: 'Provider disabled by administrator'
      });
      await client.query('COMMIT');
      return { syncId: syncJob.sync_id, status: 'skipped_provider_disabled' };
    }

    // Load connection details
    const connection = await integrationsRepo.getConnectionDecrypted(client, integration.integration_id);

    // Commit lock acquisition so worker can do I/O outside transaction
    await client.query('COMMIT');

    // Run adapter poll
    let pollResult = null;
    let pollError = null;

    try {
      const adapter = await providerRegistry.getAdapter(integration.provider_code);
      if (!adapter || typeof adapter.poll !== 'function') {
        throw new Error(`Provider ${integration.provider_code} does not implement polling`);
      }

      pollResult = await adapter.poll({
        tenantPool,
        tenantId,
        integration,
        connection,
        syncState: syncJob
      });
    } catch (err) {
      pollError = err;
    }

    // Handle results
    if (pollError) {
      const nextFailures = (syncJob.consecutive_failures || 0) + 1;
      const isDeadLetter = nextFailures >= MAX_FAILURES;
      const backoffSec = calculateBackoffSeconds(nextFailures);
      const nextPoll = isDeadLetter
        ? new Date(Date.now() + 7 * 86400 * 1000) // 1 week delay
        : new Date(Date.now() + backoffSec * 1000);

      const errorMessage = pollError.message || 'Unknown polling error';

      await integrationsRepo.completeSyncJob(tenantPool, syncJob.sync_id, {
        nextPollAt: nextPoll,
        consecutiveFailures: nextFailures,
        lastError: errorMessage
      });

      if (isDeadLetter) {
        await integrationsRepo.updateIntegrationStatusAndError(
          tenantPool,
          integration.integration_id,
          'error',
          `Polling paused: exceeded maximum consecutive failures (${MAX_FAILURES}). Last error: ${errorMessage}`
        );
      }

      return {
        syncId: syncJob.sync_id,
        status: isDeadLetter ? 'dead_letter' : 'error',
        error: errorMessage,
        consecutiveFailures: nextFailures
      };
    }

    // Polling succeeded
    const newCursor = pollResult?.nextCursor !== undefined ? pollResult.nextCursor : syncJob.cursor_value;
    const intervalSec = syncJob.poll_interval_seconds || 300;
    const nextPoll = new Date(Date.now() + intervalSec * 1000);

    await integrationsRepo.completeSyncJob(tenantPool, syncJob.sync_id, {
      nextPollAt: nextPoll,
      cursorValue: newCursor,
      consecutiveFailures: 0,
      lastError: null
    });

    return {
      syncId: syncJob.sync_id,
      status: 'success',
      processedCount: pollResult?.processedCount || 0,
      nextCursor: newCursor
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (syncJob) {
      // Clear lock on crash
      await tenantPool.query(
        'UPDATE integration_sync_state SET lock_holder = NULL, locked_until = NULL WHERE sync_id = $1',
        [syncJob.sync_id]
      ).catch(() => {});
    }
    throw err;
  } finally {
    client.release();
  }
}

let schedulerInterval = null;

function isSchedulerEnabled() {
  const flagEnabled = process.env.ENABLE_POLLING_SCHEDULER === 'true';
  const hasGoogleOauth = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  return flagEnabled && hasGoogleOauth;
}

function startScheduler({ intervalMs = 60000, getTenantPools = () => [] } = {}) {
  if (!isSchedulerEnabled()) {
    return { started: false, reason: 'DISABLED_BY_ENV_OR_MISSING_CREDENTIALS' };
  }
  if (schedulerInterval) return { started: true, running: true };

  schedulerInterval = setInterval(async () => {
    try {
      const pools = getTenantPools();
      for (const { pool, tenantId } of pools) {
        await runNextJobForTenant(pool, tenantId).catch(() => {});
      }
    } catch {}
  }, intervalMs);

  if (schedulerInterval.unref) schedulerInterval.unref();
  return { started: true };
}

function stopScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
}

module.exports = {
  calculateBackoffSeconds,
  runNextJobForTenant,
  isSchedulerEnabled,
  startScheduler,
  stopScheduler
};
