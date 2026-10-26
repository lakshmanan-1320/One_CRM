/**
 * backend/tests/shift-distribution.test.js
 *
 * Distribute a department across shifts, weekly rotation, bulk assign and the
 * duty engine on shift-change days.
 *
 * DB tests run inside ONE transaction on MASTER_DATABASE_URL that is always
 * ROLLED BACK (nothing persists).
 */

require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');

const masterDb = require('../src/infrastructure/masterDb');
const { _internal: { addDays, todayIst } } = require('../src/modules/platform/shifts/shiftDistribution.service');

const ist = (iso) => new Date(`${iso}+05:30`);
let client;
const original = { query: masterDb.query, withTransaction: masterDb.withTransaction, getClient: masterDb.getClient };
const q = async (sql, params) => (await client.query(sql, params)).rows;

async function mkUser(name, role = 'employee') {
  return (await q(
    `INSERT INTO platform_users (platform_user_name, platform_user_email, password_hash, role)
     VALUES ($1, $2, 'x', $3) RETURNING platform_user_id`,
    [name, `${name.toLowerCase()}.${process.pid}@qa-dist.com`, role]
  ))[0].platform_user_id;
}
async function mkShift(code, start, end, days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
  return (await q(
    `INSERT INTO platform_shifts (shift_name, shift_code, start_time, end_time, timezone, working_days)
     VALUES ($1, $2, $3, $4, 'Asia/Kolkata', $5) RETURNING shift_id`,
    [code, `${code}-${process.pid}`, start, end, JSON.stringify(days)]
  ))[0].shift_id;
}
const addMember = (deptId, userId) =>
  q('INSERT INTO platform_department_members (department_id, platform_user_id, max_workload) VALUES ($1, $2, 10)', [deptId, userId]);
const assignmentsOf = (userId) =>
  q(`SELECT shift_id, effective_from::text AS effective_from, effective_to::text AS effective_to
     FROM platform_user_shifts WHERE platform_user_id = $1 AND is_active ORDER BY effective_from`, [userId]);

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

  try {
    const dist = require('../src/modules/platform/shifts/shiftDistribution.service');
    const shiftsService = require('../src/modules/platform/shifts/shifts.service');

    const morning = await mkShift('QA-D-Morning', '06:00', '14:00');
    const evening = await mkShift('QA-D-Evening', '14:00', '22:00');
    const night = await mkShift('QA-D-Night', '22:00', '06:00');
    const general = await mkShift('QA-D-General', '09:00', '18:00', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    const cycle = [morning, evening, night];

    const deptId = (await q(
      "INSERT INTO platform_departments (department_name, department_code) VALUES ('QA Dist', $1) RETURNING department_id",
      [`qadist-${process.pid}`]
    ))[0].department_id;
    const agents = [];
    for (const letter of 'ABCDEFG') {
      const id = await mkUser(`QADist${letter}`);
      await addMember(deptId, id);
      agents.push(id);
    }
    const manager = await mkUser('QADistManager', 'manager');
    await addMember(deptId, manager);

    // Only this test's rotation should move (real rotations are paused inside the rolled-back transaction).
    await q('UPDATE platform_shift_rotations SET is_active = false WHERE is_active');

    const today = todayIst();
    const start = addDays(today, 1);
    const input = { department_id: deptId, shift_cycle: cycle, manager_shift_id: general, start_date: start, replace: true };

    await t.test('preview splits agents evenly, managers to General, and saves nothing', async () => {
      const plan = await dist.previewDistribution(input);
      assert.deepEqual(plan.counts, { 'QA-D-Morning': 3, 'QA-D-Evening': 2, 'QA-D-Night': 2, 'QA-D-General': 1 });
      const mgr = plan.rows.find((r) => r.platform_user_id === manager);
      assert.equal(mgr.is_manager, true);
      assert.equal(mgr.shift_id, general);
      // Alphabetical order, round robin across the cycle.
      assert.deepEqual(plan.rows.slice(0, 4).map((r) => r.shift_id), [morning, evening, night, morning]);
      assert.deepEqual(plan.uncovered, []);
      const few = await dist.previewDistribution({ ...input, overrides: agents.slice(2).map((id) => ({ platform_user_id: id, shift_id: null })) });
      assert.deepEqual(few.uncovered, ['QA-D-Night'], '2 agents across 3 shifts leaves Night empty');
      const written = await q('SELECT count(*)::int AS n FROM platform_user_shifts WHERE platform_user_id = ANY($1::uuid[])', [[...agents, manager]]);
      assert.equal(written[0].n, 0);
    });

    await t.test('preview overrides are honoured', async () => {
      const plan = await dist.previewDistribution({ ...input, overrides: [{ platform_user_id: agents[0], shift_id: night }] });
      assert.equal(plan.rows.find((r) => r.platform_user_id === agents[0]).shift_id, night);
      assert.equal(plan.counts['QA-D-Night'], 3);
      const keep = await dist.previewDistribution({ ...input, overrides: [{ platform_user_id: agents[0], shift_id: null }] });
      assert.equal(keep.rows.find((r) => r.platform_user_id === agents[0]).action, 'leave', '"Don\'t change" is respected');
    });

    await t.test('past start dates are rejected', async () => {
      await assert.rejects(dist.previewDistribution({ ...input, start_date: addDays(today, -1) }), /past/);
    });

    await t.test('without "replace", people who already have a shift are skipped', async () => {
      await q("INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from) VALUES ($1, $2, '2020-01-01')", [agents[1], night]);
      const plan = await dist.previewDistribution({ ...input, replace: false });
      const row = plan.rows.find((r) => r.platform_user_id === agents[1]);
      assert.equal(row.action, 'skip');
      assert.equal(row.current_shift_id, night);
      assert.equal(plan.counts['QA-D-Night'], 3, 'a skipped person counts on their current shift');
    });

    await t.test('apply with "replace" ends the old assignment the day before', async () => {
      const plan = await dist.applyDistribution(null, { ...input, rotate: true });
      assert.equal(plan.summary.to_assign, 8);
      assert.deepEqual(await assignmentsOf(agents[1]), [
        { shift_id: night, effective_from: '2020-01-01', effective_to: today },
        { shift_id: evening, effective_from: start, effective_to: null },
      ]);
      assert.deepEqual(await assignmentsOf(manager), [{ shift_id: general, effective_from: start, effective_to: null }]);
      const rotation = await dist.getRotation(deptId);
      assert.equal(rotation.members, 7, 'managers do not rotate');
      assert.equal(rotation.next_change_on, start);
      assert.equal(rotation.started, false);
    });

    await t.test('weekly rotation moves everyone one shift on each change day, keeping history', async () => {
      assert.equal((await dist.reconcileRotations({ now: ist(`${start}T09:00:00`) })).moved, 0, 'week 1 is already right');

      const week2 = addDays(start, 7);
      const r1 = await dist.reconcileRotations({ now: ist(`${week2}T00:30:00`) });
      assert.equal(r1.moved, 7);
      assert.equal((await dist.reconcileRotations({ now: ist(`${week2}T08:00:00`) })).moved, 0, 'idempotent');
      assert.deepEqual(await assignmentsOf(agents[0]), [
        { shift_id: morning, effective_from: start, effective_to: addDays(week2, -1) },
        { shift_id: evening, effective_from: week2, effective_to: null },
      ]);
      assert.deepEqual(await assignmentsOf(manager), [{ shift_id: general, effective_from: start, effective_to: null }]);

      // Missed a week (server down): catches up to the right shift from that week's start.
      const week4 = addDays(start, 21);
      await dist.reconcileRotations({ now: ist(`${addDays(week4, 3)}T12:00:00`) });
      const a0 = await assignmentsOf(agents[0]);
      assert.deepEqual(a0[a0.length - 1], { shift_id: morning, effective_from: week4, effective_to: null }, 'M→E→N→M');
    });

    await t.test('duty on a change day: post-midnight hours belong to yesterday\'s shift', async () => {
      const week2 = addDays(start, 7);
      // agents[2] was Night in week 1 and is Morning in week 2;
      // agents[1] was Evening in week 1 and is Night in week 2.
      const nightToMorning = agents[2];
      const eveningToNight = agents[1];
      const at = (time) => ist(`${week2}T${time}`);
      assert.equal((await shiftsService.isUserCurrentlyOnShift(nightToMorning, at('02:00:00'))).on_duty, true, 'still finishing last night');
      assert.equal((await shiftsService.isUserCurrentlyOnShift(nightToMorning, at('07:00:00'))).on_duty, true, 'morning shift');
      assert.equal((await shiftsService.isUserCurrentlyOnShift(nightToMorning, at('22:30:00'))).on_duty, false, 'no longer on nights');
      assert.equal((await shiftsService.isUserCurrentlyOnShift(eveningToNight, at('02:00:00'))).on_duty, false, 'worked the evening, not the night');
      assert.equal((await shiftsService.isUserCurrentlyOnShift(eveningToNight, at('22:30:00'))).on_duty, true, 'first night shift');

      const onDuty = (await shiftsService.getOnDutyUsers({ departmentId: deptId, referenceDate: at('02:00:00') })).map((u) => u.platform_user_id);
      assert.ok(onDuty.includes(nightToMorning));
      assert.ok(!onDuty.includes(eveningToNight));
    });

    await t.test('a manual assignment takes the person out of the rotation', async () => {
      const latest = (await q(
        'SELECT user_shift_id, shift_id FROM platform_user_shifts WHERE platform_user_id = $1 AND is_active ORDER BY effective_from DESC LIMIT 1',
        [agents[3]]
      ))[0];
      await shiftsService.removeMemberAssignment(latest.shift_id, latest.user_shift_id);
      const left = await q('SELECT 1 FROM platform_shift_rotation_members WHERE platform_user_id = $1', [agents[3]]);
      assert.equal(left.length, 0);
      assert.equal((await dist.getRotation(deptId)).members, 6);
    });

    await t.test('bulk assign puts selected people on one shift; skips existing unless replacing', async () => {
      const x = await mkUser('QADistX');
      const y = await mkUser('QADistY');
      await q("INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from) VALUES ($1, $2, '2020-01-01')", [y, morning]);
      const keep = await dist.bulkAssign(null, night, { user_ids: [x, y], effective_from: start, replace: false });
      assert.equal(keep.assigned_count, 1);
      assert.equal(keep.skipped[0].platform_user_id, y);
      const swap = await dist.bulkAssign(null, night, { user_ids: [y], effective_from: start, replace: true });
      assert.equal(swap.assigned_count, 1);
      assert.deepEqual((await assignmentsOf(y)).map((a) => a.shift_id), [morning, night]);
    });

    await t.test('stopping the rotation leaves current assignments as they are', async () => {
      await dist.stopRotation(null, deptId);
      assert.equal(await dist.getRotation(deptId), null);
      const before = await assignmentsOf(agents[0]);
      await dist.reconcileRotations({ now: ist(`${addDays(start, 70)}T12:00:00`) });
      assert.deepEqual(await assignmentsOf(agents[0]), before);
    });
  } finally {
    await client.query('ROLLBACK');
    Object.assign(masterDb, original);
    client.release();
    await masterDb.pool.end();
  }
});
