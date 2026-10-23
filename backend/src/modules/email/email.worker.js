/**
 * backend/src/modules/email/email.worker.js
 *
 * Background worker that delivers platform_email_outbox rows over SMTP.
 * Runs on the same setInterval scheduling as the SLA / Concern Queue crons.
 *
 * Delivery guarantee (documented, not exactly-once):
 *   AT-LEAST-ONCE handoff to the SMTP server for every committed PENDING row,
 *   within MAIL_MAX_ATTEMPTS. If the process dies after the server accepted a
 *   message but before the row is marked SENT, the lock expires and the row is
 *   retried, so the recipient may get it twice. Every attempt for a row reuses
 *   the same Message-ID (<email_id@domain>) so mail clients can collapse it.
 *   SMTP acceptance is not inbox delivery: later bounces are not tracked.
 */

const os = require('os');
const crypto = require('crypto');
const masterDb = require('../../infrastructure/masterDb');
const emailRepository = require('./email.repository');
const { render } = require('./templates');
const { getTransport, verifyTransport, closeTransport } = require('../../infrastructure/mail/mailer');
const { getMailConfig, deliveryBlockReason } = require('./mail.config');

// Backoff after attempt N fails (index N-1); the last value repeats.
const BACKOFF_MS = [60e3, 5 * 60e3, 15 * 60e3, 60 * 60e3, 6 * 60 * 60e3];
const WORKER_ID = `${os.hostname()}:${process.pid}:${crypto.randomBytes(3).toString('hex')}`;

let intervalId = null;
let isProcessing = false;

// The SENDING ACCOUNT is blocked or throttled by the provider (e.g. Hostinger
// "554 5.7.1 Outbound sending is disabled for this account"). Not the
// recipient's fault and usually temporary, so keep retrying.
const SENDER_ACCOUNT_BLOCK = /outbound sending is disabled|sending (is )?(disabled|blocked|suspended)|account (is )?(disabled|suspended|blocked)|quota|rate limit|too many (messages|emails|connections)|sending limit|daily limit/i;

function isSenderAccountBlock(err) {
  return SENDER_ACCOUNT_BLOCK.test(String(err?.response || err?.message || ''));
}

/** Permanent = retrying cannot help (bad recipient, rejected message). */
function isPermanentError(err) {
  const code = Number(err?.responseCode);
  if (isSenderAccountBlock(err)) return false;                    // provider-side block on our mailbox: retry until exhausted
  if (code === 535 || code === 534 || code === 530) return false; // auth: config may be fixed, retry until exhausted
  if (code >= 550 && code <= 554) return true;                    // mailbox unavailable / rejected
  if (err?.code === 'EENVELOPE' && code >= 500) return true;
  if (err?.code === 'EMESSAGE') return true;
  return false;
}

function describeError(err) {
  return [err?.code, err?.responseCode, err?.message].filter(Boolean).join(' ').slice(0, 1000);
}

function backoffFor(attempts) {
  return BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1];
}

async function deliverRow(row, { cfg, transport, workerId }) {
  // Re-check at send time: config may have changed since the row was queued.
  const blockReason = deliveryBlockReason(cfg);
  if (blockReason) {
    await emailRepository.markFinal(masterDb, row.email_id, workerId, { status: 'SUPPRESSED', reason: blockReason });
    return 'suppressed';
  }

  const domain = (cfg.fromAddress.split('@')[1] || 'localhost').toLowerCase();
  const redirectTo = cfg.redirectTo || null;
  const to = redirectTo || row.to_email;
  const subject = redirectTo ? `[${cfg.envTag} → ${row.to_email}] ${row.subject}` : row.subject;
  const threadId = row.ticket_id ? `<ticket-${row.ticket_id}@${domain}>` : undefined;

  try {
    const { html, text } = render(row.template, row.payload, { fromName: cfg.fromName });
    const info = await transport.sendMail({
      from: { name: cfg.fromName, address: cfg.fromAddress },
      to,
      subject,
      html,
      text,
      messageId: `<${row.email_id}@${domain}>`,
      references: threadId,
      inReplyTo: threadId,
      headers: {
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
        'X-Email-Event': row.event_type,
      },
    });
    await emailRepository.markSent(masterDb, row.email_id, workerId, {
      deliveredTo: to,
      smtpMessageId: info?.messageId || `<${row.email_id}@${domain}>`,
    });
    return 'sent';
  } catch (err) {
    const error = describeError(err);
    if (isPermanentError(err) || row.attempts >= row.max_attempts) {
      await emailRepository.markFinal(masterDb, row.email_id, workerId, {
        status: 'FAILED',
        reason: isPermanentError(err) ? 'PERMANENT_SMTP_ERROR' : 'ATTEMPTS_EXHAUSTED',
        error,
      });
      console.error(`[EmailWorker] ✗ ${row.event_type} to ${row.to_email} failed permanently: ${error}`);
      return 'failed';
    }
    await emailRepository.markRetry(masterDb, row.email_id, workerId, {
      error,
      nextAttemptAt: new Date(Date.now() + backoffFor(row.attempts)),
    });
    console.warn(`[EmailWorker] ${row.event_type} to ${row.to_email} attempt ${row.attempts}/${row.max_attempts} failed, will retry: ${error}`);
    return 'retried';
  }
}

/**
 * One worker cycle. Exported (with injectable transport/config/workerId) for tests.
 */
async function processOutboxOnce({ cfg = getMailConfig(), transport = null, workerId = WORKER_ID } = {}) {
  const summary = { recovered: 0, expired: 0, claimed: 0, sent: 0, retried: 0, failed: 0, suppressed: 0 };
  if (!cfg.enabled) return summary;

  summary.recovered = (await emailRepository.recoverStaleSending(masterDb)).length;
  summary.expired = (await emailRepository.expireUndeliverable(masterDb, {
    envTag: cfg.envTag,
    maxAgeHours: cfg.maxJobAgeHours,
  })).length;

  const rows = await emailRepository.claimBatch(masterDb, {
    envTag: cfg.envTag,
    batchSize: cfg.batchSize,
    workerId,
    lockTimeoutMs: cfg.lockTimeoutMs,
  });
  summary.claimed = rows.length;
  if (!rows.length) return summary;

  const smtp = transport || getTransport();
  // Sequential on purpose: one pooled SMTP connection and provider rate limits.
  for (const row of rows) {
    const outcome = await deliverRow(row, { cfg, transport: smtp, workerId });
    summary[outcome] += 1;
  }
  return summary;
}

async function tick() {
  if (isProcessing) return;
  isProcessing = true;
  try {
    const s = await processOutboxOnce();
    if (s.claimed || s.recovered || s.expired) {
      console.log(`[EmailWorker] cycle: ${JSON.stringify(s)}`);
    }
  } catch (err) {
    console.error('[EmailWorker] cycle error:', err.message);
  } finally {
    isProcessing = false;
  }
}

/**
 * Always scheduled: settings can be enabled/changed from System Settings at any
 * time, and every cycle reads the current effective config.
 */
function startEmailWorker() {
  if (intervalId) return;
  const cfg = getMailConfig();
  const blockReason = deliveryBlockReason(cfg);
  if (blockReason) {
    console.log(`[EmailWorker] Idle (${blockReason}); new ticket emails are recorded as SUPPRESSED until enabled.`);
  } else {
    console.log(
      `[EmailWorker] Sending (env: ${cfg.envTag}, every ${cfg.workerIntervalMs / 1000}s` +
        `${cfg.redirectTo ? `, ALL mail redirected to ${cfg.redirectTo}` : ''})`
    );
    verifyTransport().then((r) => {
      if (r.ok) console.log('[EmailWorker] SMTP connection verified.');
      else console.error(`[EmailWorker] SMTP verification failed (${r.code || ''} ${r.responseCode || ''}): ${r.message}`);
    });
  }
  setTimeout(() => tick().catch(() => {}), 5000);
  intervalId = setInterval(() => tick().catch(() => {}), cfg.workerIntervalMs);
}

function stopEmailWorker() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[EmailWorker] Stopped.');
  }
  closeTransport();
}

module.exports = { startEmailWorker, stopEmailWorker, processOutboxOnce, isPermanentError, isSenderAccountBlock, WORKER_ID };
