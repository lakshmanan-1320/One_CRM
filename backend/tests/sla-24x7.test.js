/**
 * backend/tests/sla-24x7.test.js
 *
 * 24/7 support on top of shifts + departments:
 *   - calendar maths (24×7, business hours, overnight, holidays, DST, legacy parity)
 *   - per-department SLA calendars, policy 24×7 override, snapshot stability, resume
 *   - shift handover, on-duty escalation chain, coverage grid, on-duty fallback
 *
 * DB tests run inside ONE transaction on MASTER_DATABASE_URL that is always
 * ROLLED BACK (nothing persists). Migration 045 is applied inside it if needed.
 */

require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const cal = require('../src/modules/platform/sla/slaCalendar');
const { legacyAddBusinessMinutes } = require('./fixtures/legacyAddBusinessMinutes');

const IST = 'Asia/Kolkata';
const ist = (iso) => new Date(`${iso}+05:30`);
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const business = (extra = {}) => ({
  is_24x7: false,
  timezone: IST,
  schedule: WEEKDAYS.map((day) => ({ day, start: '09:00', end: '18:00' })),
  holidays: [],
  ...extra,
});
const fmtIst = (d) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

// ── Pure calendar maths ─────────────────────────────────────────────────────

test('new engine reproduces the legacy business-minutes algorithm exactly', () => {
  const shifts = [
    { start_time: '09:00:00', end_time: '18:00:00', working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], timezone: IST },
    { start_time: '22:00:00', end_time: '06:00:00', working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], timezone: IST },
    { start_time: '22:00:00', end_time: '06:00:00', working_days: ['Monday', 'Wednesday', 'Friday'], timezone: IST },
  ];
  let seed = 42;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const shift of shifts) {
    const c = cal.calendarFromShift(shift);
    for (let i = 0; i < 1500; i += 1) {
      const start = new Date(Date.UTC(2026, 0, 1) + Math.floor((rnd() * 300 * 86400e3) / 60e3) * 60e3);
      const minutes = [1, 30, 90, 480, 1440, 2880][Math.floor(rnd() * 6)];
      assert.equal(cal.addWorkingMinutes(start, minutes, c).getTime(), legacyAddBusinessMinutes(start, minutes, shift).getTime());
    }
  }
});

test('24×7 counts every minute; business hours pause nights and weekends', () => {
  const fridayNight = ist('2026-10-23T22:00:00');
  assert.equal(fmtIst(cal.addWorkingMinutes(fridayNight, 30, cal.TWENTY_FOUR_SEVEN)), '2026-10-23 22:30');
  assert.equal(fmtIst(cal.addWorkingMinutes(fridayNight, 30, business())), '2026-10-26 09:30');
});

test('holidays, split shifts and overnight ranges', () => {
  const withHoliday = business({ holidays: ['2026-10-26'] }); // Monday off
  assert.equal(fmtIst(cal.addWorkingMinutes(ist('2026-10-23T17:30:00'), 60, withHoliday)), '2026-10-27 09:30');

  const lunch = business({ schedule: [{ day: 'monday', start: '09:00', end: '13:00' }, { day: 'monday', start: '14:00', end: '18:00' }] });
  assert.equal(fmtIst(cal.addWorkingMinutes(ist('2026-10-26T12:00:00'), 240, lunch)), '2026-10-26 17:00');

  const night = { is_24x7: false, timezone: IST, schedule: [{ day: 'saturday', start: '22:00', end: '06:00' }], holidays: [] };
  assert.equal(cal.isWorkingTime(ist('2026-10-25T02:00:00'), night), true, 'Sunday 02:00 belongs to Saturday night range');
  assert.equal(cal.isWorkingTime(ist('2026-10-25T07:00:00'), night), false);
});

test('daylight-saving timezones are handled (America/New_York, spring forward)', () => {
  const ny = { is_24x7: false, timezone: 'America/New_York', schedule: WEEKDAYS.map((day) => ({ day, start: '09:00', end: '17:00' })), holidays: [] };
  // Fri 6 Mar 2026 16:30 EST + 60 working min -> Mon 9 Mar 2026 09:30 EDT (UTC-4)
  const start = new Date('2026-03-06T21:30:00Z');
  assert.equal(cal.addWorkingMinutes(start, 60, ny).toISOString(), '2026-03-09T13:30:00.000Z');
});

test('workingMinutesBetween is the inverse of addWorkingMinutes', () => {
  const c = business();
  const start = ist('2026-10-22T16:10:00');
  for (const m of [5, 120, 600, 3000]) {
    const end = cal.addWorkingMinutes(start, m, c);
    assert.equal(Math.round(cal.workingMinutesBetween(start, end, c)), m);
  }
});

test('resume re-applies remaining WORKING minutes (not wall-clock)', () => {
  const sla = require('../src/modules/platform/sla/sla.service');
  // Paused Fri 17:00 with due Mon 10:00 -> 120 working minutes left (Fri 17–18, Mon 9–10)
  const r = sla.replanPausedClock({
    dueAt: ist('2026-10-26T10:00:00'),
    pausedAt: ist('2026-10-23T17:00:00'),
    now: ist('2026-10-27T09:00:00'),
    targetMinutes: 480,
    calendar: business(),
  });
  assert.equal(fmtIst(r.due_at), '2026-10-27 11:00');
  assert.equal(r.status, 'AT_RISK', '120 of 480 min left is within the last 25%');
});

// ── Database scenarios (single rolled-back transaction) ─────────────────────

const masterDb = require('../src/infrastructure/masterDb');
let client;
const original = { query: masterDb.query, withTransaction: masterDb.withTransaction, getClient: masterDb.getClient };
const q = async (sql, params) => (await client.query(sql, params)).rows;
const ctx = {};

async function mkUser(name, role = 'employee', reportsTo = null) {
  return (await q(
    `INSERT INTO platform_users (platform_user_name, platform_user_email, password_hash, role, reports_to_id)
     VALUES ($1, $2, 'x', $3, $4) RETURNING platform_user_id`,
    [name, `${name.toLowerCase()}.${process.pid}@qa-24x7.com`, role, reportsTo]
  ))[0].platform_user_id;
}
async function mkShift(code, start, end) {
  return (await q(
    `INSERT INTO platform_shifts (shift_name, shift_code, start_time, end_time, timezone, working_days)
     VALUES ($1, $2, $3, $4, 'Asia/Kolkata', '["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]')
     RETURNING shift_id`,
    [code, `${code}-${process.pid}`, start, end]
  ))[0].shift_id;
}
const assignShift = (userId, shiftId) =>
  q(`INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from) VALUES ($1, $2, '2020-01-01')`, [userId, shiftId]);
const addMember = (deptId, userId) =>
  q(`INSERT INTO platform_department_members (department_id, platform_user_id, max_workload) VALUES ($1, $2, 10)`, [deptId, userId]);
async function mkTicket(fields) {
  return (await q(
    `INSERT INTO platform_tickets (tenant_id, requester_name, requester_email, subject, description, priority, status, department_id, assigned_to, assigned_at)
     VALUES ($1, 'QA', 'qa@qa-24x7.com', $2, 'x', $3, $4, $5, $6, NOW()) RETURNING ticket_id, ticket_number`,
    [ctx.tenantId, fields.subject || 'QA 24x7', fields.priority || 'urgent', fields.status || 'IN_PROGRESS', fields.departmentId, fields.assignedTo || null]
  ))[0];
}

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
    const newestShiftBefore = (await q('SELECT start_time, end_time, working_days, timezone FROM platform_shifts WHERE is_active ORDER BY created_at DESC LIMIT 1'))[0];
    const migratedHere = !(await q("SELECT to_regclass('platform_business_hours') AS t"))[0].t;
    if (migratedHere) {
      await client.query(fs.readFileSync(path.join(__dirname, '../migrations/master/045_business_hours_and_24x7_support.sql'), 'utf8'));
    }
    const shiftsService = require('../src/modules/platform/shifts/shifts.service');
    shiftsService.invalidateDefaultSupportHoursCache();
    const sla = require('../src/modules/platform/sla/sla.service');
    const ticketsService = require('../src/modules/tickets/tickets.service');
    const { processShiftHandovers } = require('../src/modules/tickets/shiftHandover.cron');
    const { findOnDutyEscalationTarget } = require('../src/modules/tickets/escalationTarget');
    const { getDepartmentCoverage } = require('../src/modules/platform/departments/departmentCoverage.service');

    const def = (await q('SELECT * FROM platform_business_hours WHERE is_default'))[0];
    const tfs = (await q('SELECT * FROM platform_business_hours WHERE is_24x7 LIMIT 1'))[0];
    ctx.tenantId = (await q(
      `INSERT INTO tenants (tenant_name, company_code, tenant_slug, company_email, company_phone, tenant_status)
       VALUES ($1, $1, $1, 'qa@qa-24x7.com', '0', 'ACTIVE') RETURNING tenant_id`, [`qa24x7-${process.pid}`]
    ))[0].tenant_id;

    await t.test('migration seeds the default calendar from today\'s SLA shift (no behaviour change)', async () => {
      assert.ok(def && tfs, 'default + 24×7 calendars exist');
      // Seeding parity is only meaningful right after 045 runs (shifts may change later).
      if (migratedHere && newestShiftBefore) {
        const legacy = cal.calendarFromShift(newestShiftBefore);
        const seeded = cal.snapshotOf(def);
        const start = new Date('2026-10-23T16:00:00Z');
        for (const m of [30, 240, 1440]) {
          assert.equal(cal.addWorkingMinutes(start, m, seeded).getTime(), cal.addWorkingMinutes(start, m, legacy).getTime());
        }
      }
    });

    const deptId = (await q(`INSERT INTO platform_departments (department_name, department_code) VALUES ('QA Support', $1) RETURNING department_id`, [`qa24-${process.pid}`]))[0].department_id;
    // A business-hours plan created inside the test (the platform default may be 24×7).
    const biz = (await q(
      `INSERT INTO platform_business_hours (name, timezone, is_24x7, schedule) VALUES ($1, 'Asia/Kolkata', false, $2) RETURNING *`,
      [`QA Business ${process.pid}`, JSON.stringify(WEEKDAYS.map((day) => ({ day, start: '09:00', end: '18:00' })))]
    ))[0];

    await t.test('department calendar drives the SLA; snapshot + at-risk stored', async () => {
      const start = ist('2026-10-24T23:30:00'); // Saturday night
      await q('UPDATE platform_departments SET business_hours_id = $1 WHERE department_id = $2', [biz.business_hours_id, deptId]);
      const bizDeadline = await sla.calculateDynamicSlaDeadlines('urgent', start, { departmentId: deptId });
      assert.equal(bizDeadline.sla_calendar.is_24x7, false);
      await q('UPDATE platform_departments SET business_hours_id = $1 WHERE department_id = $2', [tfs.business_hours_id, deptId]);
      const d = await sla.calculateDynamicSlaDeadlines('urgent', start, { departmentId: deptId });
      const urgent = await sla.findPolicyCached('urgent');
      assert.equal(d.sla_calendar.is_24x7, true);
      assert.equal(d.first_response_due_at.getTime() - start.getTime(), urgent.first_response_time_minutes * 60e3);
      assert.equal(d.first_response_at_risk_at.getTime() - start.getTime(), urgent.first_response_time_minutes * 0.75 * 60e3);
      assert.ok(bizDeadline.first_response_due_at > d.first_response_due_at, 'business hours wait for Monday');
    });

    await t.test('priority policy with use_business_hours=false is 24×7 even in a business-hours department', async () => {
      await q('UPDATE platform_departments SET business_hours_id = $2 WHERE department_id = $1', [deptId, biz.business_hours_id]);
      const low = await sla.findPolicyCached('low');
      const c = await sla.resolveSlaCalendar({ priority: 'low', departmentId: deptId, policy: { ...low, use_business_hours: false } });
      assert.equal(c.is_24x7, true);
      const c2 = await sla.resolveSlaCalendar({ priority: 'low', departmentId: deptId, policy: { ...low, use_business_hours: true } });
      assert.equal(c2.is_24x7, false);
    });

    await t.test('ticket keeps its calendar snapshot when the calendar is edited later', async () => {
      const ticket = await mkTicket({ departmentId: deptId, status: 'IN_PROGRESS' });
      const snapshot = cal.snapshotOf(biz);
      await q('UPDATE platform_tickets SET sla_calendar = $2 WHERE ticket_id = $1', [ticket.ticket_id, JSON.stringify(snapshot)]);
      await q("UPDATE platform_business_hours SET schedule = '[{\"day\":\"sunday\",\"start\":\"01:00\",\"end\":\"02:00\"}]' WHERE business_hours_id = $1", [biz.business_hours_id]);
      const row = (await q('SELECT ticket_id, priority, department_id, sla_calendar FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0];
      assert.deepEqual((await sla.calendarForTicket(row)).schedule, snapshot.schedule);
      await q('UPDATE platform_business_hours SET schedule = $2 WHERE business_hours_id = $1', [biz.business_hours_id, JSON.stringify(biz.schedule)]);
    });

    // Shifts: Night 22–06 and Morning 06–14 every day; department opted into handover.
    const night = await mkShift('QA-Night', '22:00', '06:00');
    const morning = await mkShift('QA-Morning', '06:00', '14:00');
    const manager = await mkUser('QAManager', 'manager');
    const esha = await mkUser('QAEsha', 'employee', manager);
    const asha = await mkUser('QAAsha', 'employee', manager);
    await assignShift(esha, night);
    await assignShift(asha, morning);
    await assignShift(manager, morning);
    await addMember(deptId, esha);
    await addMember(deptId, asha);
    await q("UPDATE platform_departments SET business_hours_id = $2, handover_policy = 'URGENT_HIGH', handover_grace_minutes = 15 WHERE department_id = $1", [deptId, tfs.business_hours_id]);

    await t.test('handover waits for the grace period, then moves Urgent/High to an on-duty member', async () => {
      const ticket = await mkTicket({ departmentId: deptId, assignedTo: esha, priority: 'urgent' });
      const lowTicket = await mkTicket({ departmentId: deptId, assignedTo: esha, priority: 'low' });
      const waiting = await mkTicket({ departmentId: deptId, assignedTo: esha, priority: 'urgent', status: 'PENDING_CLIENT' });

      await processShiftHandovers({ now: ist('2026-10-25T06:05:00') }); // 5 min after night shift ended
      assert.equal((await q('SELECT assigned_to FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0].assigned_to, esha, 'within grace');

      await processShiftHandovers({ now: ist('2026-10-25T06:20:00') });
      assert.equal((await q('SELECT assigned_to FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0].assigned_to, asha);
      assert.equal((await q('SELECT assigned_to FROM platform_tickets WHERE ticket_id=$1', [lowTicket.ticket_id]))[0].assigned_to, esha, 'low priority not covered by URGENT_HIGH');
      assert.equal((await q('SELECT assigned_to FROM platform_tickets WHERE ticket_id=$1', [waiting.ticket_id]))[0].assigned_to, esha, 'paused tickets never move');

      const activity = await q("SELECT details FROM platform_ticket_activities WHERE ticket_id=$1 AND activity_type='SHIFT_HANDOVER'", [ticket.ticket_id]);
      assert.equal(activity.length, 1);
      assert.equal(activity[0].details.to_user_id, asha);
      const email = await q("SELECT recipient_id FROM platform_email_outbox WHERE ticket_id=$1 AND event_type='TICKET_HANDOVER'", [ticket.ticket_id]);
      assert.deepEqual(email.map((e) => e.recipient_id), [asha]);
    });

    await t.test('no one on duty: ticket stays, Super Admins alerted exactly once', async () => {
      await q('UPDATE platform_department_members SET is_active = false WHERE department_id=$1 AND platform_user_id=$2', [deptId, asha]);
      const ticket = await mkTicket({ departmentId: deptId, assignedTo: esha, priority: 'high' });
      for (let i = 0; i < 3; i += 1) await processShiftHandovers({ now: ist('2026-10-25T10:00:00') });
      assert.equal((await q('SELECT assigned_to FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0].assigned_to, esha);
      const alerts = await q("SELECT 1 FROM platform_ticket_activities WHERE ticket_id=$1 AND activity_type='SHIFT_HANDOVER_NO_COVERAGE'", [ticket.ticket_id]);
      assert.equal(alerts.length, 1);
      await q('UPDATE platform_department_members SET is_active = true WHERE department_id=$1 AND platform_user_id=$2', [deptId, asha]);
    });

    await t.test('escalation goes to the on-duty person, never an off-duty manager', async () => {
      const ticket = { assigned_to: esha, department_id: deptId };
      const day = await findOnDutyEscalationTarget({ ticket, at: ist('2026-10-25T10:00:00') });
      assert.equal(day.path, 'REPORTING_MANAGER');
      assert.equal(day.target.platform_user_id, manager);

      const atNight = await findOnDutyEscalationTarget({ ticket, at: ist('2026-10-25T02:00:00') });
      assert.equal(atNight.target, null, 'manager is on the morning shift');
      assert.equal(atNight.path, 'NO_ON_DUTY_MANAGER');

      // A supervisory department member on the night shift catches it.
      const lead = await mkUser('QALead', 'manager');
      await assignShift(lead, night);
      await addMember(deptId, lead);
      const withLead = await findOnDutyEscalationTarget({ ticket, at: ist('2026-10-25T02:00:00') });
      assert.equal(withLead.path, 'DEPARTMENT_SUPERVISOR');
      assert.equal(withLead.target.platform_user_id, lead);
    });

    await t.test('coverage grid flags hours a 24×7 department leaves uncovered', async () => {
      const coverage = await getDepartmentCoverage(deptId, { at: ist('2026-10-21T12:00:00') });
      assert.equal(coverage.calendar.is_24x7, true);
      const monday = coverage.days.find((d) => d.day === 'monday');
      assert.equal(monday.hours[3].on_duty >= 1, true, 'night shift covers 03:00');
      assert.equal(monday.hours[16].on_duty, 0, 'nobody 14:00–22:00');
      assert.ok(coverage.gaps.some((g) => g.day === 'monday' && g.from === '14:00' && g.to === '22:00'), JSON.stringify(coverage.gaps));
    });

    await t.test('users without a shift follow default support hours, not the newest shift', async () => {
      const loner = await mkUser('QALoner');
      await mkShift('QA-Newest-Night', '22:00', '06:00'); // newest shift must not affect unassigned users
      shiftsService.invalidateDefaultSupportHoursCache();
      const defCal = cal.snapshotOf((await q('SELECT * FROM platform_business_hours WHERE is_default'))[0]);
      for (const when of ['2026-10-26T11:00:00', '2026-10-26T23:00:00']) {
        const duty = await shiftsService.isUserCurrentlyOnShift(loner, ist(when));
        assert.equal(duty.on_duty, cal.isWorkingTime(ist(when), defCal), when);
        assert.equal(duty.reason, 'DEFAULT_SUPPORT_HOURS');
      }
    });

    await t.test('classifying a ticket stores the department calendar and at-risk moments', async () => {
      const ticket = await mkTicket({ departmentId: null, status: 'OPEN', assignedTo: null });
      await q('UPDATE platform_tickets SET needs_triage = true, priority = NULL WHERE ticket_id=$1', [ticket.ticket_id]);
      const cat = (await q(
        `INSERT INTO platform_ticket_categories (department_id, category_name, category_code, default_priority, is_active)
         VALUES ($1, 'QA Cat', $2, 'urgent', true) RETURNING category_id`, [deptId, `qacat-${process.pid}`]
      ))[0];
      const saAuth = { type: 'platform', panel: 'super_admin', platformUserId: manager, user: { role: 'super_admin', platform_user_name: 'QA' } };
      await ticketsService.classifyTicket(saAuth, ticket.ticket_id, { category_id: cat.category_id });
      const row = (await q('SELECT sla_calendar, first_response_at_risk_at, first_response_due_at FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0];
      assert.equal(row.sla_calendar.is_24x7, true);
      assert.ok(row.first_response_at_risk_at < row.first_response_due_at);
    });

    await t.test('reopening starts a fresh resolution SLA (same target as a new ticket) and keeps the old result in history', async () => {
      const ticket = await mkTicket({ departmentId: deptId, assignedTo: asha, priority: 'urgent', status: 'RESOLVED' });
      await q(
        `UPDATE platform_tickets SET resolution_due_at = NOW() - interval '3 hours', resolution_sla_status = 'BREACHED',
                escalation_level = 2, escalation_reason = 'SLA_MANAGER_GRACE_EXPIRED', resolved_at = NOW() - interval '1 hour',
                sla_calendar = $2 WHERE ticket_id = $1`,
        [ticket.ticket_id, JSON.stringify(cal.snapshotOf(tfs))]
      );
      const urgent = await sla.findPolicyCached('urgent');
      const clientAuth = { type: 'tenant', tenantId: ctx.tenantId, userId: null, user: { user_name: 'QA Client', email: 'qa@qa-24x7.com' } };

      const before = Date.now();
      await ticketsService.reopenClientTicket(clientAuth, ticket.ticket_id, { reason: 'still not working' });
      const row = (await q(
        'SELECT status, resolution_due_at, resolution_sla_status, escalation_level, escalation_reason, reopen_count, reopened_at FROM platform_tickets WHERE ticket_id = $1',
        [ticket.ticket_id]
      ))[0];
      assert.equal(row.status, 'IN_PROGRESS');
      assert.equal(row.resolution_sla_status, 'ON_TRACK');
      assert.equal(row.escalation_level, 0);
      assert.equal(row.escalation_reason, null);
      assert.equal(row.reopen_count, 1);
      const target = urgent.resolution_time_minutes * 60e3;
      const dueIn = row.resolution_due_at.getTime() - before;
      assert.ok(dueIn >= target - 5e3 && dueIn <= target + 60e3, `new deadline = reopen + ${urgent.resolution_time_minutes} min (got ${Math.round(dueIn / 60e3)} min)`);
      const act = (await q("SELECT details FROM platform_ticket_activities WHERE ticket_id = $1 AND activity_type = 'TICKET_REOPENED'", [ticket.ticket_id]))[0];
      assert.equal(act.details.previous_resolution_sla_status, 'BREACHED', 'first result stays in history');
      assert.ok(act.details.new_resolution_due_at);

      // Resolved within the new deadline -> FULFILLED (no longer judged against the old deadline)
      const saAuth = { type: 'platform', panel: 'super_admin', platformUserId: manager, user: { role: 'super_admin', platform_user_name: 'QA' } };
      await ticketsService.updatePlatformTicketStatus(saAuth, ticket.ticket_id, { status: 'RESOLVED', resolution_notes: 'Fixed again for QA reopen test' });
      assert.equal((await q('SELECT resolution_sla_status FROM platform_tickets WHERE ticket_id = $1', [ticket.ticket_id]))[0].resolution_sla_status, 'FULFILLED');

      // Support reopening counts too
      await ticketsService.updatePlatformTicketStatus(saAuth, ticket.ticket_id, { status: 'IN_PROGRESS', reason: 'QA staff reopen' });
      const again = (await q('SELECT reopen_count, resolution_sla_status FROM platform_tickets WHERE ticket_id = $1', [ticket.ticket_id]))[0];
      assert.equal(again.reopen_count, 2);
      assert.equal(again.resolution_sla_status, 'ON_TRACK');
    });

    await t.test('a ticket deliberately given to an off-shift agent is not moved by shift handover', async () => {
      // Department moves Urgent/High at shift end (set earlier); esha works nights (22-06).
      const ticket = await mkTicket({ departmentId: deptId, assignedTo: esha, priority: 'urgent' });
      await q('UPDATE platform_tickets SET assignment_override = true WHERE ticket_id = $1', [ticket.ticket_id]);
      await processShiftHandovers({ now: ist('2026-10-25T10:00:00') }); // esha off shift for hours
      assert.equal((await q('SELECT assigned_to FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0].assigned_to, esha, 'override assignment stays put');

      // Without the flag the same ticket would be handed over (control case).
      const control = await mkTicket({ departmentId: deptId, assignedTo: esha, priority: 'urgent' });
      await processShiftHandovers({ now: ist('2026-10-25T10:00:00') });
      assert.equal((await q('SELECT assigned_to FROM platform_tickets WHERE ticket_id=$1', [control.ticket_id]))[0].assigned_to, asha);

      // A manual assignment sets the flag from the assignee's duty status at that moment.
      const saAuth = { type: 'platform', panel: 'super_admin', platformUserId: manager, user: { role: 'super_admin', platform_user_name: 'QA' } };
      await ticketsService.manualAssignTicket(saAuth, ticket.ticket_id, { platform_user_id: asha, override_shift: true, override_reason: 'QA' });
      const ashaOnDuty = (await shiftsService.isUserCurrentlyOnShift(asha)).on_duty;
      const row = (await q('SELECT assigned_to, assignment_override FROM platform_tickets WHERE ticket_id=$1', [ticket.ticket_id]))[0];
      assert.equal(row.assigned_to, asha);
      assert.equal(row.assignment_override, !ashaOnDuty, 'flag only when the chosen person is off shift');
    });

    await t.test('replies are not part of the client activity timeline (they live in the chat)', async () => {
      const ticket = await mkTicket({ departmentId: deptId, assignedTo: asha, status: 'IN_PROGRESS' });
      await q(
        `INSERT INTO platform_ticket_activities (ticket_id, actor_type, actor_name, activity_type, details)
         VALUES ($1, 'platform_user', 'QA', 'TICKET_REPLY_SENT', '{}'), ($1, 'client_user', 'QA', 'TICKET_CLIENT_REPLIED', '{}'),
                ($1, 'client_user', 'QA', 'TICKET_REOPENED', '{}')`,
        [ticket.ticket_id]
      );
      const view = await ticketsService.getClientTicketById({ type: 'tenant', tenantId: ctx.tenantId }, ticket.ticket_id);
      const types = (view.activities || []).map((a) => a.activity_type);
      assert.ok(!types.includes('TICKET_REPLY_SENT'));
      assert.ok(!types.includes('TICKET_CLIENT_REPLIED'));
      assert.ok(types.includes('TICKET_REOPENED'));
    });
  } finally {
    await client.query('ROLLBACK');
    Object.assign(masterDb, original);
    client.release();
    await masterDb.pool.end();
  }
});
