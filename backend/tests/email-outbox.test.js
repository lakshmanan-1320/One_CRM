/**
 * backend/tests/email-outbox.test.js
 *
 * Ticket email outbox tests. Run: npm run test:email
 *
 * Everything runs inside ONE outer transaction on MASTER_DATABASE_URL that is
 * always ROLLED BACK, so no data persists. Ticket-service transactions are
 * mapped onto SAVEPOINTs, so real BEGIN/COMMIT/ROLLBACK paths are exercised.
 * SMTP is a fake transport, except the optional live wrong-credentials test
 * (set MAIL_LIVE_TEST=1; it only attempts an SMTP login that must fail).
 */

require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const masterDb = require('../src/infrastructure/masterDb');
const ticketsService = require('../src/modules/tickets/tickets.service');
const ticketsRepository = require('../src/modules/tickets/tickets.repository');
const ticketEmails = require('../src/modules/email/ticketEmails');
const emailService = require('../src/modules/email/email.service');
const emailRepository = require('../src/modules/email/email.repository');
const { processOutboxOnce } = require('../src/modules/email/email.worker');
const { overrideMailConfig, resetMailConfig, getMailConfig } = require('../src/modules/email/mail.config');
const { buildTransport } = require('../src/infrastructure/mail/mailer');

const ENV_TAG = `test-${process.pid}`;
const REDIRECT = 'qa-inbox@insighttechnology.in';
let client;
let ctx = {};
const original = { query: masterDb.query, withTransaction: masterDb.withTransaction, getClient: masterDb.getClient };

const q = async (sql, params) => (await client.query(sql, params)).rows;
const outboxFor = (ticketId) =>
  q('SELECT * FROM platform_email_outbox WHERE ticket_id = $1 ORDER BY created_at, event_type, to_email', [ticketId]);

function fakeTransport(behaviour = () => null) {
  const calls = [];
  return {
    calls,
    async sendMail(msg) {
      calls.push(msg);
      const err = behaviour(msg, calls.length);
      if (err) throw err;
      return { messageId: msg.messageId };
    },
  };
}
const smtpError = (code, responseCode, message) => Object.assign(new Error(message), { code, responseCode });

/** Inserts a PENDING row directly (for worker tests). */
async function insertPending(overrides = {}) {
  const row = await emailRepository.insertOutboxRow(client, {
    event_type: 'TEST_EVENT',
    event_id: `${Date.now()}-${Math.random()}`,
    dedupe_key: `TEST:${Date.now()}:${Math.random()}`,
    ticket_id: ctx.ticketA.ticket_id,
    recipient_type: 'platform_user',
    to_email: 'agent@acme-qa.com',
    subject: '[TEST] worker',
    template: 'ticket_assigned',
    payload: { ticket: { ticket_number: ctx.ticketA.ticket_number }, app_url: 'http://localhost:5173/platform/tickets' },
    env_tag: ENV_TAG,
    status: 'PENDING',
    max_attempts: 3,
    ...overrides,
  });
  return row.email_id;
}
const rowById = async (id) => (await q('SELECT * FROM platform_email_outbox WHERE email_id = $1', [id]))[0];
const makeDue = (id) => client.query('UPDATE platform_email_outbox SET next_attempt_at = NOW() WHERE email_id = $1', [id]);

test.before(async () => {
  client = await masterDb.pool.connect();
  await client.query('BEGIN');

  // Apply 032 inside the rolled-back transaction if this database lacks it.
  const hasOutbox = (await q("SELECT to_regclass('platform_email_outbox') AS t"))[0].t;
  if (!hasOutbox) {
    await client.query(fs.readFileSync(path.join(__dirname, '../migrations/master/032_create_platform_email_outbox.sql'), 'utf8'));
  }
  if (!(await q("SELECT to_regclass('platform_business_hours') AS t"))[0].t) {
    await client.query(fs.readFileSync(path.join(__dirname, '../migrations/master/045_business_hours_and_24x7_support.sql'), 'utf8'));
  }

  // Route all DB access through the single test client; nested transactions -> savepoints.
  let sp = 0;
  masterDb.query = (text, params) => client.query(text, params);
  masterDb.withTransaction = async (cb) => {
    const name = `wt_${++sp}`;
    await client.query(`SAVEPOINT ${name}`);
    try { const r = await cb(client); await client.query(`RELEASE SAVEPOINT ${name}`); return r; }
    catch (e) { await client.query(`ROLLBACK TO SAVEPOINT ${name}`); throw e; }
  };
  masterDb.getClient = async () => {
    const name = `gc_${++sp}`;
    let open = false;
    return {
      query: async (text, params) => {
        if (text === 'BEGIN') { open = true; return client.query(`SAVEPOINT ${name}`); }
        if (text === 'COMMIT') { open = false; return client.query(`RELEASE SAVEPOINT ${name}`); }
        if (text === 'ROLLBACK') { if (!open) return null; open = false; return client.query(`ROLLBACK TO SAVEPOINT ${name}`); }
        return client.query(text, params);
      },
      release() {},
    };
  };

  overrideMailConfig({
    enabled: true, nodeEnv: 'development', redirectTo: REDIRECT, envTag: ENV_TAG,
    host: 'smtp.test', user: 'u', pass: 'p', fromAddress: 'noreply@insighttechnology.in',
    maxAttempts: 3, batchSize: 50, lockTimeoutMs: 60000, maxJobAgeHours: 24,
    clientPortalProtocol: 'https', clientPortalPort: '',
  });

  // Fixtures: two tenants with trusted domains (plus an inactive decoy domain on A).
  const mkTenant = async (code) => (await q(
    `INSERT INTO tenants (tenant_name, company_code, tenant_slug, company_email, company_phone, tenant_status)
     VALUES ($1, $1, $1, $2, '0000000000', 'ACTIVE') RETURNING tenant_id`,
    [`qa-${code}-${process.pid}`, `${code}@acme-qa.com`]
  ))[0].tenant_id;
  ctx.tenantA = await mkTenant('a');
  ctx.tenantB = await mkTenant('b');
  await q(`INSERT INTO tenant_domains (tenant_id, domain, is_primary, domain_status) VALUES
    ($1, $3, true, 'active'), ($1, $4, false, 'inactive'), ($2, $5, true, 'active')`,
    [ctx.tenantA, ctx.tenantB, `a-${process.pid}.acme-qa.com`, `decoy-${process.pid}.acme-qa.com`, `b-${process.pid}.other-qa.com`]);

  ctx.authA = { type: 'tenant', tenantId: ctx.tenantA, userId: null, user: { user_name: 'Client A', email: 'client.a@acme-qa.com' } };
  ctx.authB = { type: 'tenant', tenantId: ctx.tenantB, userId: null, user: { user_name: 'Client B', email: 'client.b@other-qa.com' } };
  ctx.superAdmin = (await q("SELECT * FROM platform_users WHERE role = 'super_admin' AND platform_user_status = 'active' LIMIT 1"))[0];
  ctx.saAuth = { type: 'platform', panel: 'super_admin', platformUserId: ctx.superAdmin.platform_user_id, user: { ...ctx.superAdmin, hierarchy_level: 1 } };
  ctx.superAdminCount = (await q("SELECT count(*)::int n FROM platform_users WHERE role='super_admin' AND platform_user_status='active'"))[0].n;

  ctx.ticketA = await ticketsService.createClientTicket(ctx.authA, { is_other: true, subject: 'QA outbox ticket A', description: 'Printer on fire' });
});

test.after(async () => {
  await client.query('ROLLBACK');
  Object.assign(masterDb, original);
  resetMailConfig();
  client.release();
  await masterDb.pool.end();
});

test('ticket creation enqueues receipt + review rows in the same transaction', async () => {
  const rows = await outboxFor(ctx.ticketA.ticket_id);
  const receipt = rows.filter((r) => r.event_type === 'TICKET_RECEIVED');
  const review = rows.filter((r) => r.event_type === 'TICKET_NEEDS_REVIEW');
  assert.equal(receipt.length, 1);
  assert.equal(receipt[0].to_email, 'client.a@acme-qa.com');
  assert.equal(receipt[0].status, 'PENDING');
  assert.equal(review.length, ctx.superAdminCount, 'one review email per active Super Admin');
  const activity = await q("SELECT activity_id FROM platform_ticket_activities WHERE ticket_id=$1 AND activity_type='TICKET_CREATED'", [ctx.ticketA.ticket_id]);
  assert.equal(receipt[0].event_id, activity[0].activity_id, 'stable event id = creation activity id');
});

test('rollback: a failed ticket transaction leaves no outbox rows', async () => {
  const subject = `QA rollback ${Date.now()}`;
  const orig = ticketsRepository.createAttachment;
  ticketsRepository.createAttachment = async () => { throw new Error('simulated crash before commit'); };
  try {
    await assert.rejects(ticketsService.createClientTicket(ctx.authA, {
      is_other: true, subject, description: 'x',
      attachments: [{ file_name: 'a.txt', file_content_base64: 'aGVsbG8=', file_size: 5 }],
    }), /simulated crash/);
  } finally {
    ticketsRepository.createAttachment = orig;
  }
  assert.equal((await q('SELECT count(*)::int n FROM platform_tickets WHERE subject=$1', [subject]))[0].n, 0);
  assert.equal((await q("SELECT count(*)::int n FROM platform_email_outbox WHERE payload->'ticket'->>'subject' = $1", [subject]))[0].n, 0);
});

test('internal notes never email; public replies email only the requester', async () => {
  const before = (await outboxFor(ctx.ticketA.ticket_id)).length;
  await ticketsService.addPlatformTicketMessage(ctx.saAuth, ctx.ticketA.ticket_id, { message: 'internal only note', is_internal: true });
  assert.equal((await outboxFor(ctx.ticketA.ticket_id)).length, before, 'internal note created no email');

  await ticketsService.addPlatformTicketMessage(ctx.saAuth, ctx.ticketA.ticket_id, { message: 'Hello from support', is_internal: false });
  const replies = (await outboxFor(ctx.ticketA.ticket_id)).filter((r) => r.event_type === 'TICKET_AGENT_REPLIED');
  assert.equal(replies.length, 1);
  assert.equal(replies[0].to_email, 'client.a@acme-qa.com');
  assert.equal(replies[0].payload.preview, 'Hello from support');
  assert.equal(await ticketEmails.agentReplied(client, { ticket: ctx.ticketA, messageId: 'x', message: 'y', isInternal: true }).then((r) => r.length), 0);
});

test('duplicate cron events produce exactly one row per recipient', async () => {
  const ticket = { ...ctx.ticketA, assigned_to: null };
  const deadline = new Date('2026-01-01T10:00:00Z');
  for (let run = 0; run < 3; run += 1) {
    await masterDb.withTransaction((tx) => ticketEmails.slaSuperAdminEscalation(tx, { ticket, reason: 'SLA_RESOLUTION_BREACHED', deadline }));
  }
  const rows = (await outboxFor(ctx.ticketA.ticket_id)).filter((r) => r.event_type === 'SLA_SUPER_ADMIN_ESCALATION');
  assert.equal(rows.length, ctx.superAdminCount);
  // A genuinely new breach (different deadline) is a new event.
  await masterDb.withTransaction((tx) => ticketEmails.slaSuperAdminEscalation(tx, { ticket, reason: 'SLA_RESOLUTION_BREACHED', deadline: new Date('2026-01-02T10:00:00Z') }));
  assert.equal((await outboxFor(ctx.ticketA.ticket_id)).filter((r) => r.event_type === 'SLA_SUPER_ADMIN_ESCALATION').length, ctx.superAdminCount * 2);
});

test('unassigned client reply: designated department recipients, else Super Admins', async () => {
  const dept = (await q(`INSERT INTO platform_departments (department_name, department_code, is_active)
                         VALUES ('QA Dept', $1, true) RETURNING department_id`, [`QA${process.pid}`]))[0];
  const ticket = { ...ctx.ticketA, assigned_to: null, department_id: dept.department_id };
  await masterDb.withTransaction((tx) => ticketEmails.clientReplied(tx, { ticket, messageId: 'm-1', clientName: 'Client A', message: 'hi' }));
  let rows = (await outboxFor(ctx.ticketA.ticket_id)).filter((r) => r.event_type === 'TICKET_CLIENT_REPLIED' && r.event_id === 'm-1');
  assert.equal(rows.length, ctx.superAdminCount, 'no designee -> Super Admins');
  assert.ok(rows.every((r) => r.recipient_id !== null));

  const member = (await q("SELECT platform_user_id, platform_user_email FROM platform_users WHERE role <> 'super_admin' AND platform_user_status='active' LIMIT 1"))[0];
  const nonDesignated = (await q("SELECT platform_user_id FROM platform_users WHERE role <> 'super_admin' AND platform_user_status='active' AND platform_user_id <> $1 LIMIT 1", [member.platform_user_id]))[0];
  await q(`INSERT INTO platform_department_members (department_id, platform_user_id, max_workload, receives_unassigned_alerts)
           VALUES ($1, $2, 5, true)`, [dept.department_id, member.platform_user_id]);
  if (nonDesignated) {
    await q('INSERT INTO platform_department_members (department_id, platform_user_id, max_workload) VALUES ($1, $2, 5)', [dept.department_id, nonDesignated.platform_user_id]);
  }
  await masterDb.withTransaction((tx) => ticketEmails.clientReplied(tx, { ticket, messageId: 'm-2', clientName: 'Client A', message: 'hi again' }));
  rows = (await outboxFor(ctx.ticketA.ticket_id)).filter((r) => r.event_id === 'm-2');
  assert.deepEqual(rows.map((r) => r.recipient_id), [member.platform_user_id], 'only the designated member, not the whole department');
});

test('tenant isolation: links come from the ticket tenant\'s trusted domain records', async () => {
  const receiptA = (await outboxFor(ctx.ticketA.ticket_id)).find((r) => r.event_type === 'TICKET_RECEIVED');
  assert.equal(receiptA.payload.portal_url, `https://a-${process.pid}.acme-qa.com/support/tickets`);
  assert.equal(receiptA.tenant_id, ctx.tenantA);

  const ticketB = await ticketsService.createClientTicket(ctx.authB, { is_other: true, subject: 'QA outbox ticket B', description: 'B issue' });
  const receiptB = (await outboxFor(ticketB.ticket_id)).find((r) => r.event_type === 'TICKET_RECEIVED');
  assert.equal(receiptB.to_email, 'client.b@other-qa.com');
  assert.equal(receiptB.tenant_id, ctx.tenantB);
  assert.equal(receiptB.payload.portal_url, `https://b-${process.pid}.other-qa.com/support/tickets`);
  assert.ok(!JSON.stringify(receiptB.payload).includes('acme-qa'), 'no tenant A data in tenant B email');

  // Inactive primary domain -> no link at all (never falls back to a request Host header).
  await q("UPDATE tenant_domains SET domain_status='inactive' WHERE tenant_id=$1", [ctx.tenantB]);
  assert.equal(await emailService.resolveClientPortalUrl(client, ctx.tenantB), null);
});

test('worker crash: stale SENDING row is recovered and delivered once', async () => {
  const id = await insertPending();
  // Worker A claims the row and "dies" (never completes); its lock expires.
  await emailRepository.claimBatch(client, { envTag: ENV_TAG, batchSize: 50, workerId: 'worker-A', lockTimeoutMs: 60000 });
  assert.equal((await rowById(id)).status, 'SENDING');
  await client.query("UPDATE platform_email_outbox SET locked_until = NOW() - interval '1 second' WHERE email_id=$1", [id]);

  const transport = fakeTransport();
  const s = await processOutboxOnce({ cfg: getMailConfig(), transport, workerId: 'worker-B' });
  assert.ok(s.recovered >= 1);
  const row = await rowById(id);
  assert.equal(row.status, 'SENT');
  assert.equal(row.attempts, 2, 'the interrupted attempt counts');
  assert.equal(transport.calls.filter((m) => m.messageId === `<${id}@insighttechnology.in>`).length, 1);
  // The dead worker cannot overwrite the outcome afterwards.
  assert.equal(await emailRepository.markRetry(client, id, 'worker-A', { error: 'late', nextAttemptAt: new Date() }), false);
});

test('retry exhaustion: retryable errors back off, then FAILED after max attempts', async () => {
  const id = await insertPending({ max_attempts: 3 });
  const transport = fakeTransport(() => smtpError('EAUTH', 535, 'Invalid login: 535 authentication failed'));
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await makeDue(id);
    await processOutboxOnce({ cfg: getMailConfig(), transport, workerId: 'worker-R' });
    const row = await rowById(id);
    if (attempt < 3) {
      assert.equal(row.status, 'PENDING');
      assert.equal(row.status_reason, 'RETRY_SCHEDULED');
      assert.ok(new Date(row.next_attempt_at) > new Date(), 'backoff pushes the next attempt into the future');
    } else {
      assert.equal(row.status, 'FAILED');
      assert.equal(row.status_reason, 'ATTEMPTS_EXHAUSTED');
      assert.match(row.last_error, /EAUTH/);
    }
  }
  assert.equal(transport.calls.filter((m) => m.messageId === `<${id}@insighttechnology.in>`).length, 3);
});

test('permanent SMTP rejection fails immediately without retries', async () => {
  const id = await insertPending();
  const transport = fakeTransport(() => smtpError('EENVELOPE', 550, '550 mailbox unavailable'));
  await processOutboxOnce({ cfg: getMailConfig(), transport, workerId: 'worker-P' });
  const row = await rowById(id);
  assert.equal(row.status, 'FAILED');
  assert.equal(row.status_reason, 'PERMANENT_SMTP_ERROR');
  assert.equal(row.attempts, 1);
});

test('dev safety: redirect, suppression, stale and foreign jobs are never delivered', async () => {
  // Redirect: real recipient never receives development mail.
  const id = await insertPending({ to_email: 'real.customer@acme-qa.com' });
  const transport = fakeTransport();
  await processOutboxOnce({ cfg: getMailConfig(), transport, workerId: 'worker-D' });
  const sent = transport.calls.find((m) => m.messageId === `<${id}@insighttechnology.in>`);
  assert.equal(sent.to, REDIRECT);
  assert.match(sent.subject, /real\.customer@acme-qa\.com/);
  assert.equal((await rowById(id)).delivered_to, REDIRECT);

  // No redirect outside production -> SUPPRESSED at enqueue, and stays unsent.
  overrideMailConfig({ redirectTo: '' });
  const [noRedirectId] = await masterDb.withTransaction((tx) => ticketEmails.ticketAssigned(tx, {
    ticket: ctx.ticketA, assigneeId: ctx.superAdmin.platform_user_id, activityId: `dev-${Date.now()}`,
  }));
  assert.equal((await rowById(noRedirectId)).status_reason, 'NO_DEV_REDIRECT');

  // Disabled -> SUPPRESSED; enabling later does not flush the backlog.
  overrideMailConfig({ enabled: false, redirectTo: REDIRECT });
  const [disabledId] = await masterDb.withTransaction((tx) => ticketEmails.ticketAssigned(tx, {
    ticket: ctx.ticketA, assigneeId: ctx.superAdmin.platform_user_id, activityId: `off-${Date.now()}`,
  }));
  overrideMailConfig({ enabled: true });
  const t2 = fakeTransport();
  await processOutboxOnce({ cfg: getMailConfig(), transport: t2, workerId: 'worker-D2' });
  assert.equal((await rowById(disabledId)).status, 'SUPPRESSED');
  assert.equal((await rowById(noRedirectId)).status, 'SUPPRESSED');
  assert.ok(!t2.calls.some((m) => [disabledId, noRedirectId].some((x) => m.messageId.includes(x))));

  // Another environment's row and a too-old row are expired, not sent.
  const foreign = await insertPending({ env_tag: 'some-other-env' });
  const old = await insertPending();
  await client.query("UPDATE platform_email_outbox SET created_at = NOW() - interval '3 days' WHERE email_id=$1", [old]);
  const t3 = fakeTransport();
  await processOutboxOnce({ cfg: getMailConfig(), transport: t3, workerId: 'worker-D3' });
  assert.equal((await rowById(foreign)).status_reason, 'ENV_MISMATCH');
  assert.equal((await rowById(old)).status_reason, 'TOO_OLD');
  assert.equal(t3.calls.filter((m) => [foreign, old].some((x) => m.messageId.includes(x))).length, 0);
});

test('an outbox write failure never breaks the ticket operation', async () => {
  const orig = emailRepository.insertOutboxRow;
  emailRepository.insertOutboxRow = async () => { throw new Error('simulated outbox failure'); };
  let ticket;
  try {
    ticket = await ticketsService.createClientTicket(ctx.authA, { is_other: true, subject: 'QA resilient ticket', description: 'still works' });
  } finally {
    emailRepository.insertOutboxRow = orig;
  }
  assert.ok(ticket?.ticket_id, 'ticket committed');
  assert.equal((await q('SELECT count(*)::int n FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0].n, 1);
  assert.equal((await outboxFor(ticket.ticket_id)).length, 0);
});

test('incorrect SMTP credentials: retry is scheduled and tickets are unaffected (live)', { skip: process.env.MAIL_LIVE_TEST !== '1' }, async () => {
  const id = await insertPending();
  const real = { ...getMailConfig(), host: process.env.MAIL_HOST, port: Number(process.env.MAIL_PORT || 465), secure: true,
    user: process.env.MAIL_USERNAME, pass: 'definitely-wrong-password' };
  const transport = buildTransport(real);
  try {
    await processOutboxOnce({ cfg: getMailConfig(), transport, workerId: 'worker-L' });
  } finally {
    transport.close();
  }
  const row = await rowById(id);
  assert.equal(row.status, 'PENDING');
  assert.equal(row.status_reason, 'RETRY_SCHEDULED');
  assert.match(row.last_error, /EAUTH|535/);
  assert.equal((await q('SELECT status FROM platform_tickets WHERE ticket_id=$1', [ctx.ticketA.ticket_id]))[0].status, 'OPEN');
});

test('provider block on the sending account (Hostinger 554 5.7.1) retries instead of failing', async () => {
  const id = await insertPending();
  const hostingerBlock = Object.assign(new Error('Message failed: 554 5.7.1 Outbound sending is disabled for this account'), {
    code: 'EMESSAGE', responseCode: 554, response: '554 5.7.1 Outbound sending is disabled for this account',
  });
  await processOutboxOnce({ cfg: getMailConfig(), transport: fakeTransport(() => hostingerBlock), workerId: 'worker-H' });
  const row = await rowById(id);
  assert.equal(row.status, 'PENDING', 'queued ticket emails survive a temporary account block');
  assert.equal(row.status_reason, 'RETRY_SCHEDULED');
  assert.match(row.last_error, /Outbound sending is disabled/);
});
