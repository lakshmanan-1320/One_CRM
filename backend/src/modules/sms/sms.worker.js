/**
 * src/modules/sms/sms.worker.js
 *
 * Background worker for SMS:
 *   1. Delivery — hands queued sms_outbox rows to the tenant's provider
 *      (retries network/provider outages with backoff).
 *   2. Status sync — asks the provider for delivery results of messages sent
 *      in the last 72 hours (MSG91 keeps logs for 3 days); older open
 *      messages are marked 'unknown'.
 * Each change is pushed to the sender over Socket.IO as `sms:status`.
 */

const os = require('os');
const crypto = require('crypto');
const smsRepository = require('./sms.repository');
const messageRepository = require('./smsMessage.repository');
const smsService = require('./sms.service');
const SmsProviderError = require('./providers/smsProviderError');
const { resolveById } = require('../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../infrastructure/tenant/TenantConnectionManager');
const { emitToRoom } = require('../../realtime/socket.emitter');
const { getTenantUserRoom } = require('../../realtime/socket.rooms');

const WORKER_ID = `${os.hostname()}:${process.pid}:${crypto.randomBytes(3).toString('hex')}`;
const DELIVERY_INTERVAL_MS = Number(process.env.SMS_WORKER_INTERVAL_MS) || 10000;
const STATUS_SYNC_INTERVAL_MS = Number(process.env.SMS_STATUS_SYNC_INTERVAL_MS) || 2 * 60 * 1000;
const BACKOFF_MS = [30e3, 2 * 60e3, 10 * 60e3];
const RESULT_WINDOW_HOURS = 72;
const SENDABLE_STATUSES = new Set(['active', 'validated']); // validated = test messages before activation

let deliveryTimer = null;
let statusTimer = null;
let delivering = false;
let syncing = false;

async function tenantPool(tenantId) {
  return getTenantPool(tenantId, await resolveById(tenantId));
}

function notify(tenantId, userId, payload) {
  if (userId) emitToRoom(getTenantUserRoom(tenantId, userId), 'sms:status', payload);
}

async function failMessage(row, pool, workerId, message) {
  await smsRepository.markOutboxFailed(row.sms_id, workerId, message);
  if (pool) await messageRepository.markFailed(pool, row.message_id, message);
  notify(row.tenant_id, row.payload?.userId, { messageId: row.message_id, status: 'failed', errorMessage: message });
  return 'failed';
}

async function deliverRow(row, workerId) {
  let pool = null;
  try {
    pool = await tenantPool(row.tenant_id);
    const { config, provider, credentials } = await smsService.loadAccount(row.tenant_id);
    if (!SENDABLE_STATUSES.has(config.status)) {
      return failMessage(row, pool, workerId, 'SMS is turned off for this company.');
    }
    const { requestId } = await provider.send(credentials, {
      templateId: row.payload.providerTemplateId,
      mobile: row.payload.mobile,
      variables: row.payload.variables,
      body: row.payload.body,
      sender: row.payload.sender || config.sender_id,
    });
    await smsRepository.markOutboxSent(row.sms_id, workerId, requestId);
    await messageRepository.markSent(pool, row.message_id, requestId);
    notify(row.tenant_id, row.payload.userId, { messageId: row.message_id, status: 'sent' });
    return 'sent';
  } catch (err) {
    const retryable = err instanceof SmsProviderError ? err.retryable : !err.status; // unknown/DB errors: retry
    const message = smsService.describeError(err);
    if (retryable && row.attempts < row.max_attempts) {
      await smsRepository.markOutboxRetry(row.sms_id, workerId, {
        error: message,
        nextAttemptAt: new Date(Date.now() + BACKOFF_MS[Math.min(row.attempts, BACKOFF_MS.length) - 1]),
      });
      console.warn(`[SmsWorker] attempt ${row.attempts}/${row.max_attempts} failed, will retry: ${err.message}`);
      return 'retried';
    }
    console.error(`[SmsWorker] message ${row.message_id} failed: ${err.message}`);
    return failMessage(row, pool, workerId, message);
  }
}

/** One delivery cycle. Exported for tests. */
async function processOutboxOnce({ workerId = WORKER_ID, batchSize = 20 } = {}) {
  const summary = { recovered: 0, claimed: 0, sent: 0, retried: 0, failed: 0 };

  const recovered = await smsRepository.recoverStaleOutbox();
  summary.recovered = recovered.length;
  for (const row of recovered.filter((r) => r.status === 'FAILED')) {
    try {
      await messageRepository.markFailed(await tenantPool(row.tenant_id), row.message_id, 'The message could not be sent.');
    } catch (err) {
      console.error('[SmsWorker] could not update recovered message:', err.message);
    }
  }

  const rows = await smsRepository.claimOutboxBatch({ batchSize, workerId, lockTimeoutMs: 60000 });
  summary.claimed = rows.length;
  for (const row of rows) {
    summary[await deliverRow(row, workerId)] += 1;
  }
  return summary;
}

async function syncTenantStatuses(tenantId) {
  const pool = await tenantPool(tenantId);
  const awaiting = await messageRepository.listAwaitingResult(pool, RESULT_WINDOW_HOURS);
  let updated = 0;

  if (awaiting.length) {
    const { provider, credentials } = await smsService.loadAccount(tenantId);
    const results = await provider.fetchStatuses(credentials);
    const byRequest = new Map(results.map((result) => [result.requestId, result]));
    for (const message of awaiting) {
      const result = byRequest.get(message.provider_request_id);
      if (!result) continue;
      await messageRepository.applyDeliveryResult(pool, message.message_id, result);
      notify(tenantId, message.user_id, { messageId: message.message_id, status: result.status });
      updated += 1;
    }
  }

  for (const expired of await messageRepository.markUnknownOlderThan(pool, RESULT_WINDOW_HOURS)) {
    notify(tenantId, expired.user_id, { messageId: expired.message_id, status: 'unknown' });
  }
  return updated;
}

/** One status-sync cycle across tenants with recent messages. Exported for tests. */
async function syncStatusesOnce() {
  const tenantIds = await smsRepository.findTenantsWithRecentSends(RESULT_WINDOW_HOURS + 24);
  let updated = 0;
  for (const tenantId of tenantIds) {
    try {
      updated += await syncTenantStatuses(tenantId);
    } catch (err) {
      console.error(`[SmsWorker] status sync failed for tenant ${tenantId}: ${err.message}`);
    }
  }
  return { tenants: tenantIds.length, updated };
}

async function deliveryTick() {
  if (delivering) return;
  delivering = true;
  try {
    const s = await processOutboxOnce();
    if (s.claimed || s.recovered) console.log(`[SmsWorker] cycle: ${JSON.stringify(s)}`);
  } catch (err) {
    console.error('[SmsWorker] cycle error:', err.message);
  } finally {
    delivering = false;
  }
}

async function statusTick() {
  if (syncing) return;
  syncing = true;
  try {
    const s = await syncStatusesOnce();
    if (s.updated) console.log(`[SmsWorker] status sync: ${JSON.stringify(s)}`);
  } catch (err) {
    console.error('[SmsWorker] status sync error:', err.message);
  } finally {
    syncing = false;
  }
}

/** Runs a delivery cycle right away (called after a message is queued). */
function kick() {
  if (deliveryTimer) setImmediate(() => deliveryTick().catch(() => {}));
}

function startSmsWorker() {
  if (deliveryTimer) return;
  deliveryTimer = setInterval(() => deliveryTick().catch(() => {}), DELIVERY_INTERVAL_MS);
  statusTimer = setInterval(() => statusTick().catch(() => {}), STATUS_SYNC_INTERVAL_MS);
  setTimeout(() => deliveryTick().catch(() => {}), 5000);
  console.log(`[SmsWorker] Started (delivery every ${DELIVERY_INTERVAL_MS / 1000}s, status sync every ${STATUS_SYNC_INTERVAL_MS / 1000}s).`);
}

function stopSmsWorker() {
  if (deliveryTimer) clearInterval(deliveryTimer);
  if (statusTimer) clearInterval(statusTimer);
  deliveryTimer = null;
  statusTimer = null;
}

module.exports = { startSmsWorker, stopSmsWorker, kick, processOutboxOnce, syncStatusesOnce, WORKER_ID };
