/**
 * backend/tests/ticket-access.test.js
 *
 * Department-based ticket access:
 *   - managers see and act on every ticket of their departments, whoever it is assigned to
 *   - other departments are off limits (list, detail, reassign, reclassify, status, replies, attachments)
 *   - reassignment stays inside the ticket's department
 *   - Super Admin sees everything; unclassified tickets are Super Admin triage
 *
 * DB tests run inside ONE transaction on MASTER_DATABASE_URL that is always
 * ROLLED BACK (nothing persists).
 */

require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');

const masterDb = require('../src/infrastructure/masterDb');

let client;
const original = { query: masterDb.query, withTransaction: masterDb.withTransaction, getClient: masterDb.getClient };
const q = async (sql, params) => (await client.query(sql, params)).rows;

async function mkUser(name, role) {
  return (await q(
    `INSERT INTO platform_users (platform_user_name, platform_user_email, password_hash, role)
     VALUES ($1, $2, 'x', $3) RETURNING platform_user_id`,
    [name, `${name.toLowerCase()}.${process.pid}@qa-access.com`, role]
  ))[0].platform_user_id;
}
const authOf = (id, role, isSupervisory) => ({
  type: 'platform',
  panel: role === 'super_admin' ? 'super_admin' : 'platform',
  platformUserId: id,
  user: { role, is_supervisory: isSupervisory, platform_user_name: `QA ${role}` },
});

test('DB scenarios', async (t) => {
  client = await masterDb.pool.connect();
  await client.query('BEGIN');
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

  try {
    const tickets = require('../src/modules/tickets/tickets.service');
    const { canAccessTicket } = require('../src/modules/tickets/ticketAccess');

    const tenantId = (await q(
      `INSERT INTO tenants (tenant_name, company_code, tenant_slug, company_email, company_phone, tenant_status)
       VALUES ($1, $1, $1, 'qa@qa-access.com', '0', 'ACTIVE') RETURNING tenant_id`, [`qaaccess-${process.pid}`]
    ))[0].tenant_id;
    const mkDept = async (code) => (await q(
      'INSERT INTO platform_departments (department_name, department_code) VALUES ($1, $2) RETURNING department_id',
      [`QA ${code}`, `qa-${code}-${process.pid}`]
    ))[0].department_id;
    const billing = await mkDept('billing');
    const technical = await mkDept('technical');
    const addMember = (dept, user) =>
      q('INSERT INTO platform_department_members (department_id, platform_user_id, max_workload) VALUES ($1, $2, 10)', [dept, user]);

    const mgrA = await mkUser('QAMgrA', 'manager');     // Billing
    const mgrB = await mkUser('QAMgrB', 'manager');     // Billing
    const mgrTech = await mkUser('QAMgrTech', 'manager'); // Technical
    const agent1 = await mkUser('QAAgent1', 'employee');  // Billing
    const agent2 = await mkUser('QAAgent2', 'employee');  // Billing
    const techAgent = await mkUser('QATechAgent', 'employee'); // Technical
    for (const [d, u] of [[billing, mgrA], [billing, mgrB], [billing, agent1], [billing, agent2], [technical, mgrTech], [technical, techAgent]]) {
      await addMember(d, u);
    }
    const superAdmin = (await q("SELECT platform_user_id FROM platform_users WHERE role = 'super_admin' LIMIT 1"))[0].platform_user_id;

    const asMgrB = authOf(mgrB, 'manager', true);
    const asMgrTech = authOf(mgrTech, 'manager', true);
    const asAgent2 = authOf(agent2, 'employee', false);
    const asSuper = authOf(superAdmin, 'super_admin', false);

    const mkTicket = async ({ departmentId, assignedTo = null, status = 'IN_PROGRESS', subject }) => (await q(
      `INSERT INTO platform_tickets (tenant_id, requester_name, requester_email, subject, description, priority, status, department_id, assigned_to, assigned_at, needs_triage)
       VALUES ($1, 'QA', 'qa@qa-access.com', $2, 'x', 'medium', $3, $4, $5, NOW(), $6) RETURNING ticket_id`,
      [tenantId, subject, status, departmentId, assignedTo, !departmentId]
    ))[0].ticket_id;
    const billingTicket = await mkTicket({ departmentId: billing, assignedTo: agent1, subject: `QA-ACCESS-${process.pid} billing` });
    const techTicket = await mkTicket({ departmentId: technical, assignedTo: techAgent, subject: `QA-ACCESS-${process.pid} technical` });
    const triageTicket = await mkTicket({ departmentId: null, status: 'OPEN', subject: `QA-ACCESS-${process.pid} triage` });
    const search = `QA-ACCESS-${process.pid}`;
    const listIds = async (auth) => (await tickets.listSuperAdminTickets(auth, { search, limit: 50 })).tickets.map((x) => x.ticket_id);

    await t.test('a manager sees every ticket of their department plus Needs Review, not other departments', async () => {
      const ids = await listIds(asMgrB);
      assert.ok(ids.includes(billingTicket), 'Billing ticket assigned to someone else is visible');
      assert.ok(!ids.includes(techTicket));
      assert.ok(ids.includes(triageTicket), 'managers can triage unclassified tickets');
      const res = await tickets.listSuperAdminTickets(asMgrB, { search, limit: 50 });
      assert.equal(res.total, 2, 'total respects the same scope');
    });

    await t.test('an agent sees their department queue only (no Needs Review); Super Admin sees everything', async () => {
      assert.deepEqual(await listIds(asAgent2), [billingTicket]);
      const all = await listIds(asSuper);
      for (const id of [billingTicket, techTicket, triageTicket]) assert.ok(all.includes(id));
    });

    await t.test('opening another department\'s ticket is forbidden', async () => {
      assert.equal((await tickets.getSuperAdminTicketById(asMgrB, billingTicket)).ticket_id, billingTicket);
      await assert.rejects(tickets.getSuperAdminTicketById(asMgrTech, billingTicket), { code: 'FORBIDDEN_TICKET_ACCESS' });
      assert.equal((await tickets.getSuperAdminTicketById(asMgrB, triageTicket)).ticket_id, triageTicket);
      await assert.rejects(tickets.getSuperAdminTicketById(asAgent2, triageTicket), { code: 'FORBIDDEN_TICKET_ACCESS' });
      await assert.rejects(tickets.getAssignableMembers(billingTicket, asMgrTech), { code: 'FORBIDDEN_TICKET_ACCESS' });
    });

    await t.test('a manager classifies a Needs Review ticket into their own department only', async () => {
      const mkCat = async (dept, code) => (await q(
        `INSERT INTO platform_ticket_categories (department_id, category_name, category_code, default_priority, is_active)
         VALUES ($1, $2, $3, 'medium', true) RETURNING category_id`,
        [dept, `QA ${code}`, `qa-${code}-${process.pid}`]
      ))[0].category_id;
      const billingCat = await mkCat(billing, 'billcat');
      const techCat = await mkCat(technical, 'techcat');

      const cats = await tickets.listClientCategories(asMgrB);
      assert.equal(cats.find((c) => c.category_id === billingCat).can_claim, true);
      assert.equal(cats.find((c) => c.category_id === techCat).can_claim, false);

      await assert.rejects(tickets.classifyTicket(asMgrB, triageTicket, { category_id: techCat }), { code: 'CLAIM_OTHER_DEPARTMENT' });
      await assert.rejects(tickets.classifyTicket(asAgent2, triageTicket, { category_id: billingCat }), { code: 'FORBIDDEN_TICKET_ACCESS' });
      await tickets.classifyTicket(asMgrB, triageTicket, { category_id: billingCat });
      const row = (await q('SELECT department_id, needs_triage FROM platform_tickets WHERE ticket_id = $1', [triageTicket]))[0];
      assert.equal(row.department_id, billing);
      assert.equal(row.needs_triage, false);
      assert.ok(!(await listIds(asMgrTech)).includes(triageTicket), 'claimed ticket left the shared queue');
    });

    await t.test('a manager reassigns within their department; never across departments', async () => {
      const assign = (auth, to) =>
        tickets.manualAssignTicket(auth, billingTicket, { platform_user_id: to, override_shift: true, override_reason: 'QA access test' });
      const done = await assign(asMgrB, agent2);
      assert.equal(done.assigned_to, agent2, 'reassigned a ticket that was not theirs');
      await assert.rejects(assign(asMgrTech, agent1), { code: 'FORBIDDEN_TICKET_ACCESS' });
      await assert.rejects(assign(asMgrB, techAgent), { code: 'DEPARTMENT_MISMATCH' });
      await assert.rejects(assign(asAgent2, agent1), { code: 'ROLE_FORBIDDEN' }, 'agents cannot reassign');
    });

    await t.test('assigning to an off-shift agent needs the admin override; then it is recorded and kept', async () => {
      // A shift with no working days: agent1 is certainly off shift right now.
      const neverShift = (await q(
        `INSERT INTO platform_shifts (shift_name, shift_code, start_time, end_time, timezone, working_days)
         VALUES ('QA Never', $1, '09:00', '10:00', 'Asia/Kolkata', '[]') RETURNING shift_id`,
        [`qa-never-${process.pid}`]
      ))[0].shift_id;
      await q("INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from) VALUES ($1, $2, '2020-01-01')", [agent1, neverShift]);
      const ticket = await mkTicket({ departmentId: billing, assignedTo: agent2, subject: `QA-ACCESS-${process.pid} override` });

      await assert.rejects(
        tickets.manualAssignTicket(asMgrB, ticket, { platform_user_id: agent1 }),
        { code: 'OFF_DUTY_MEMBER' },
        'off shift without override is refused'
      );
      await tickets.manualAssignTicket(asMgrB, ticket, { platform_user_id: agent1, override_shift: true, override_reason: 'Called her, she is on it' });
      const row = (await q('SELECT assigned_to, assignment_override FROM platform_tickets WHERE ticket_id = $1', [ticket]))[0];
      assert.equal(row.assigned_to, agent1);
      assert.equal(row.assignment_override, true, 'shift handover will leave it with her');
      const act = (await q(
        "SELECT details FROM platform_ticket_activities WHERE ticket_id = $1 AND activity_type = 'TICKET_REASSIGNED' ORDER BY created_at DESC LIMIT 1",
        [ticket]
      ))[0];
      assert.equal(act.details.assignment_method, 'ADMIN_OVERRIDE');
      assert.equal(act.details.override_reason, 'Called her, she is on it');

      // Super Admin can override too; reassigning to an on-shift agent clears the mark.
      await tickets.manualAssignTicket(asSuper, ticket, { platform_user_id: agent2 });
      assert.equal((await q('SELECT assignment_override FROM platform_tickets WHERE ticket_id = $1', [ticket]))[0].assignment_override, false);
    });

    await t.test('a manager resolves and closes a colleague\'s ticket; other departments cannot', async () => {
      await assert.rejects(
        tickets.updatePlatformTicketStatus(asMgrTech, billingTicket, { status: 'RESOLVED', resolution_notes: 'Fixed by QA access test' }),
        { code: 'FORBIDDEN_TICKET_ACCESS' }
      );
      await tickets.updatePlatformTicketStatus(asMgrB, billingTicket, { status: 'RESOLVED', resolution_notes: 'Fixed by QA access test' });
      const closed = await tickets.updatePlatformTicketStatus(asMgrB, billingTicket, { status: 'CLOSED' });
      assert.equal(closed.status, 'CLOSED');
    });

    await t.test('replies on another department\'s ticket are forbidden', async () => {
      await assert.rejects(
        tickets.addPlatformTicketMessage(asMgrB, techTicket, { message: 'hello', is_internal: true }),
        { code: 'FORBIDDEN_TICKET_ACCESS' }
      );
    });

    await t.test('a manager escalated to from another department can still open that ticket', async () => {
      await q('UPDATE platform_tickets SET escalated_to_manager_id = $2, escalation_level = 1 WHERE ticket_id = $1', [techTicket, mgrA]);
      const asMgrA = authOf(mgrA, 'manager', true);
      assert.equal((await tickets.getSuperAdminTicketById(asMgrA, techTicket)).ticket_id, techTicket);
      assert.ok((await listIds(asMgrA)).includes(techTicket));
    });

    await t.test('realtime ticket room uses the same rule', async () => {
      const row = (await q('SELECT department_id, assigned_to, escalated_to_manager_id FROM platform_tickets WHERE ticket_id = $1', [techTicket]))[0];
      assert.equal(await canAccessTicket(asMgrTech, row), true);
      assert.equal(await canAccessTicket(asMgrB, row), false);
      assert.equal(await canAccessTicket(asSuper, row), true);
    });

    await t.test('leaving a department removes access', async () => {
      await q('UPDATE platform_department_members SET is_active = false WHERE department_id = $1 AND platform_user_id = $2', [billing, mgrB]);
      assert.ok(!(await listIds(asMgrB)).includes(billingTicket));
    });
  } finally {
    await client.query('ROLLBACK');
    Object.assign(masterDb, original);
    client.release();
    await masterDb.pool.end();
  }
});
