/**
 * backend/src/modules/email/email.repository.js
 *
 * Outbox persistence and worker state transitions. Every function takes the
 * db/client explicitly so inserts can join the caller's ticket transaction.
 *
 * State machine:
 *   PENDING ──claim──▶ SENDING ──ok──▶ SENT
 *                         │ ├─retryable──▶ PENDING (backoff)
 *                         │ └─permanent / attempts exhausted──▶ FAILED
 *                         └─lock expired (worker crash)──▶ PENDING | FAILED
 *   SUPPRESSED / EXPIRED: never delivered (mail disabled, no dev redirect,
 *   environment mismatch, too old).
 */

const ROW_COLUMNS = `
  email_id, event_type, event_id, dedupe_key, ticket_id, tenant_id, recipient_type,
  recipient_id, to_email, delivered_to, subject, template, payload, env_tag, status,
  status_reason, attempts, max_attempts, next_attempt_at, locked_by, locked_until,
  last_error, smtp_message_id, sent_at, created_at
`;

/** Inserts one outbox row; a duplicate dedupe_key is silently ignored. */
async function insertOutboxRow(db, row) {
  const res = await db.query(
    `INSERT INTO platform_email_outbox (
       event_type, event_id, dedupe_key, ticket_id, tenant_id, recipient_type, recipient_id,
       to_email, subject, template, payload, env_tag, status, status_reason, max_attempts
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING email_id`,
    [
      row.event_type,
      row.event_id,
      row.dedupe_key,
      row.ticket_id || null,
      row.tenant_id || null,
      row.recipient_type,
      row.recipient_id || null,
      row.to_email,
      row.subject.slice(0, 300),
      row.template,
      JSON.stringify(row.payload || {}),
      row.env_tag,
      row.status,
      row.status_reason || null,
      row.max_attempts,
    ]
  );
  return res.rows[0] || null;
}

/**
 * Worker-crash recovery: SENDING rows whose lock expired go back to PENDING
 * (or FAILED when out of attempts). The attempt was already counted at claim.
 */
async function recoverStaleSending(db) {
  const res = await db.query(
    `UPDATE platform_email_outbox
     SET status = CASE WHEN attempts >= max_attempts THEN 'FAILED' ELSE 'PENDING' END,
         status_reason = CASE WHEN attempts >= max_attempts THEN 'ATTEMPTS_EXHAUSTED' ELSE 'RECOVERED_STALE_LOCK' END,
         last_error = COALESCE(last_error, '') || CASE WHEN last_error IS NULL THEN '' ELSE E'\\n' END
                      || 'Lock expired while SENDING (worker stopped mid-delivery); delivery outcome unknown.',
         locked_by = NULL,
         locked_until = NULL,
         next_attempt_at = NOW()
     WHERE status = 'SENDING' AND locked_until < NOW()
     RETURNING email_id, status`
  );
  return res.rows;
}

/** Never deliver rows from another environment or older than the age limit. */
async function expireUndeliverable(db, { envTag, maxAgeHours }) {
  const res = await db.query(
    `UPDATE platform_email_outbox
     SET status = 'EXPIRED',
         status_reason = CASE WHEN env_tag <> $1 THEN 'ENV_MISMATCH' ELSE 'TOO_OLD' END,
         locked_by = NULL, locked_until = NULL
     WHERE status = 'PENDING'
       AND (env_tag <> $1 OR created_at < NOW() - make_interval(hours => $2::int))
     RETURNING email_id, status_reason`,
    [envTag, maxAgeHours]
  );
  return res.rows;
}

/** Atomically claims due rows; SKIP LOCKED keeps concurrent workers disjoint. */
async function claimBatch(db, { envTag, batchSize, workerId, lockTimeoutMs }) {
  const res = await db.query(
    `WITH due AS (
       SELECT email_id FROM platform_email_outbox
       WHERE status = 'PENDING' AND next_attempt_at <= NOW() AND env_tag = $1
       ORDER BY next_attempt_at, created_at
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     UPDATE platform_email_outbox o
     SET status = 'SENDING',
         attempts = o.attempts + 1,
         locked_by = $3,
         locked_until = NOW() + make_interval(secs => $4::double precision / 1000)
     FROM due
     WHERE o.email_id = due.email_id
     RETURNING ${ROW_COLUMNS.split(',').map((c) => `o.${c.trim()}`).join(', ')}`,
    [envTag, batchSize, workerId, lockTimeoutMs]
  );
  return res.rows;
}

// Every completion is conditional on still owning the lock, so a worker whose
// lock was recovered cannot overwrite the newer owner's outcome.
async function markSent(db, emailId, workerId, { deliveredTo, smtpMessageId }) {
  const res = await db.query(
    `UPDATE platform_email_outbox
     SET status = 'SENT', status_reason = NULL, sent_at = NOW(), delivered_to = $3,
         smtp_message_id = $4, locked_by = NULL, locked_until = NULL
     WHERE email_id = $1 AND status = 'SENDING' AND locked_by = $2`,
    [emailId, workerId, deliveredTo, smtpMessageId]
  );
  return res.rowCount > 0;
}

async function markRetry(db, emailId, workerId, { error, nextAttemptAt }) {
  const res = await db.query(
    `UPDATE platform_email_outbox
     SET status = 'PENDING', status_reason = 'RETRY_SCHEDULED', last_error = $3,
         next_attempt_at = $4, locked_by = NULL, locked_until = NULL
     WHERE email_id = $1 AND status = 'SENDING' AND locked_by = $2`,
    [emailId, workerId, error, nextAttemptAt]
  );
  return res.rowCount > 0;
}

async function markFinal(db, emailId, workerId, { status, reason, error = null }) {
  const res = await db.query(
    `UPDATE platform_email_outbox
     SET status = $3, status_reason = $4, last_error = COALESCE($5, last_error),
         locked_by = NULL, locked_until = NULL
     WHERE email_id = $1 AND status = 'SENDING' AND locked_by = $2`,
    [emailId, workerId, status, reason, error]
  );
  return res.rowCount > 0;
}

module.exports = {
  insertOutboxRow,
  recoverStaleSending,
  expireUndeliverable,
  claimBatch,
  markSent,
  markRetry,
  markFinal,
};
