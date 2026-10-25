/**
 * backend/src/modules/email/email.service.js
 *
 * Transactional outbox producer. Ticket code calls these helpers with its own
 * transaction client BEFORE COMMIT, so email rows commit or roll back together
 * with the ticket change (no lost notifications on a crash after commit).
 *
 * Enqueue runs inside a SAVEPOINT: if writing the outbox row fails, only that
 * write is undone and the ticket operation continues. SMTP is never contacted
 * here — delivery happens asynchronously in email.worker.js.
 */

const emailRepository = require('./email.repository');
const { getMailConfig, deliveryBlockReason } = require('./mail.config');

const SUPER_ADMIN_ROLE = 'super_admin';
// Reserved / non-routable TLDs used by placeholder data (e.g. admin@client.internal).
const NON_DELIVERABLE_TLD = /\.(local|localhost|internal|invalid|test|example|lan)$/i;
const EMAIL_SHAPE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]+$/;

let savepointSeq = 0;

function normalizeEmail(email) {
  const value = String(email || '').trim().toLowerCase();
  if (!EMAIL_SHAPE.test(value) || value.length > 320) return null;
  if (NON_DELIVERABLE_TLD.test(value.split('@')[1])) return null;
  return value;
}

/** Minimal, non-sensitive ticket fields embedded in every email payload. */
function ticketSnapshot(ticket) {
  return {
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    subject: ticket.subject || null,
    priority: ticket.priority || null,
    department_name: ticket.department_name || null,
    requester_name: ticket.requester_name || null,
  };
}

/**
 * Writes one outbox row per unique deliverable recipient.
 * dedupe_key = event_type:event_id:recipient, so replaying the same business
 * event (cron re-run, retried request) never creates a second email.
 */
async function enqueueEmail(db, { eventType, eventId, ticket, recipients, template, subject, payload = {} }) {
  if (!eventId) throw new Error(`enqueueEmail(${eventType}) requires a stable eventId`);
  const cfg = getMailConfig();
  const blockReason = deliveryBlockReason(cfg);
  const seen = new Set();
  const inserted = [];

  for (const recipient of recipients || []) {
    const email = normalizeEmail(recipient?.email);
    if (!email || seen.has(email)) continue;
    seen.add(email);

    const row = await emailRepository.insertOutboxRow(db, {
      event_type: eventType,
      event_id: String(eventId),
      dedupe_key: `${eventType}:${eventId}:${email}`,
      ticket_id: ticket?.ticket_id || null,
      tenant_id: recipient.type === 'tenant_user' ? ticket?.tenant_id || null : null,
      recipient_type: recipient.type,
      recipient_id: recipient.id || null,
      to_email: email,
      subject,
      template,
      payload: { ...payload, recipient_name: recipient.name || null },
      env_tag: cfg.envTag,
      // Rows created while delivery is blocked are SUPPRESSED permanently, so
      // enabling email later never flushes a stale development backlog.
      status: blockReason ? 'SUPPRESSED' : 'PENDING',
      status_reason: blockReason,
      max_attempts: cfg.maxAttempts,
    });
    if (row) inserted.push(row.email_id);
  }
  return inserted;
}

/**
 * Runs `fn` inside a SAVEPOINT of the caller's open transaction. Any failure is
 * logged and undone without aborting the surrounding ticket transaction.
 */
async function enqueueSafely(client, label, fn) {
  const savepoint = `email_outbox_${++savepointSeq}`;
  try {
    await client.query(`SAVEPOINT ${savepoint}`);
  } catch (err) {
    console.error(`[email] ${label}: enqueue skipped (no open transaction): ${err.message}`);
    return [];
  }
  try {
    const result = await fn();
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
    return result;
  } catch (err) {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`).catch(() => {});
    console.error(`[email] ${label}: enqueue failed, ticket operation continues:`, err.message);
    return [];
  }
}

// ── Recipient resolution (always within the caller's transaction) ──────────

async function platformRecipients(db, userIds) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return [];
  const res = await db.query(
    `SELECT platform_user_id, platform_user_email, platform_user_name
     FROM platform_users
     WHERE platform_user_id = ANY($1::uuid[]) AND platform_user_status = 'active'`,
    [ids]
  );
  return res.rows.map((u) => ({
    type: 'platform_user',
    id: u.platform_user_id,
    email: u.platform_user_email,
    name: u.platform_user_name,
  }));
}

async function superAdminRecipients(db) {
  const res = await db.query(
    `SELECT platform_user_id FROM platform_users
     WHERE role = $1 AND platform_user_status = 'active'`,
    [SUPER_ADMIN_ROLE]
  );
  return platformRecipients(db, res.rows.map((r) => r.platform_user_id));
}

/**
 * Unassigned client reply: department members explicitly designated to
 * receive these alerts; otherwise active Super Admins (never the whole
 * department by default).
 */
async function unassignedReplyRecipients(db, departmentId) {
  if (departmentId) {
    const res = await db.query(
      `SELECT m.platform_user_id
       FROM platform_department_members m
       JOIN platform_departments d ON d.department_id = m.department_id AND d.is_active = true
       WHERE m.department_id = $1 AND m.is_active = true AND m.receives_unassigned_alerts = true`,
      [departmentId]
    );
    const designated = await platformRecipients(db, res.rows.map((r) => r.platform_user_id));
    if (designated.length) return designated;
  }
  return superAdminRecipients(db);
}

/** The ticket's requester (snapshot stored on the ticket row). */
function requesterRecipient(ticket) {
  if (!ticket?.tenant_id || !ticket.requester_email) return [];
  return [{
    type: 'tenant_user',
    id: ticket.requester_tenant_user_id || null,
    email: ticket.requester_email,
    name: ticket.requester_name || null,
  }];
}

/**
 * Client portal link from TRUSTED tenant_domains records for the ticket's own
 * tenant (primary active domain first). Never derived from a request Host
 * header. Returns null when the tenant has no active domain.
 */
async function resolveClientPortalUrl(db, tenantId) {
  if (!tenantId) return null;
  const res = await db.query(
    `SELECT d.domain
     FROM tenant_domains d
     JOIN tenants t ON t.tenant_id = d.tenant_id
     WHERE d.tenant_id = $1 AND d.domain_status = 'active' AND t.tenant_status = 'ACTIVE'
     ORDER BY d.is_primary DESC, (d.domain_type = 'custom') DESC, d.created_at ASC
     LIMIT 1`,
    [tenantId]
  );
  const domain = res.rows[0]?.domain;
  if (!domain || !/^[a-z0-9.-]+$/i.test(domain)) return null;
  const cfg = getMailConfig();
  const port = cfg.clientPortalPort ? `:${cfg.clientPortalPort}` : '';
  return `${cfg.clientPortalProtocol}://${domain}${port}/support/tickets`;
}

function platformTicketsUrl() {
  return `${getMailConfig().platformAppUrl}/platform/tickets`;
}

/** Stable per-transaction event id for flows without a natural activity id. */
async function transactionEventId(db) {
  const res = await db.query('SELECT txid_current()::text AS txid');
  return `tx:${res.rows[0].txid}`;
}

module.exports = {
  normalizeEmail,
  ticketSnapshot,
  enqueueEmail,
  enqueueSafely,
  platformRecipients,
  superAdminRecipients,
  unassignedReplyRecipients,
  requesterRecipient,
  resolveClientPortalUrl,
  platformTicketsUrl,
  transactionEventId,
};
