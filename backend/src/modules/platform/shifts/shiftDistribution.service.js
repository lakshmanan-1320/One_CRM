/**
 * backend/src/modules/platform/shifts/shiftDistribution.service.js
 *
 * Bulk staffing for 24/7 departments:
 *   - distribute: split a department evenly across shifts (managers -> their own
 *     shift, e.g. General), preview first, then apply in one transaction
 *   - weekly rotation: every N days each member moves to the next shift in the cycle
 *   - bulk assign: put several selected people on one shift
 *
 * Assignment history is preserved: a change ends the current assignment the day
 * before the new one starts (or replaces it if it hasn't started yet).
 * Manually assigning a person removes them from their department's rotation.
 */

const masterDb = require('../../../infrastructure/masterDb');
const ApiError = require('../../../common/errors/ApiError');
const { audit } = require('../../../common/services/audit.service');
const { getZonedTimeComponents } = require('./shifts.service');

const TZ = 'Asia/Kolkata'; // assignment dates are IST calendar dates

// ── Date helpers (YYYY-MM-DD strings) ──────────────────────────────────────
// pg returns DATE columns as local-midnight Dates, so read the local calendar parts.
const pad = (n) => String(n).padStart(2, '0');
const toDateStr = (d) => {
  if (typeof d === 'string') return d.slice(0, 10);
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};
const todayIst = (now = new Date()) => getZonedTimeComponents(now, TZ).dateString;
function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// ── Data access ─────────────────────────────────────────────────────────────
async function loadShifts(db, ids) {
  const res = await db.query(
    `SELECT shift_id, shift_name, start_time, end_time, is_active FROM platform_shifts WHERE shift_id = ANY($1::uuid[])`,
    [ids]
  );
  const byId = new Map(res.rows.map((s) => [s.shift_id, s]));
  for (const id of ids) {
    const s = byId.get(id);
    if (!s) throw ApiError.badRequest('A selected shift no longer exists.', 'SHIFT_NOT_FOUND');
    if (!s.is_active) throw ApiError.badRequest(`Shift "${s.shift_name}" is inactive.`, 'SHIFT_INACTIVE');
  }
  return byId;
}

/** Active department members (active accounts) with role, supervisory flag and assignments from `fromDate` on. */
async function loadDepartmentMembers(db, departmentId, fromDate) {
  const dept = (await db.query('SELECT department_id, department_name FROM platform_departments WHERE department_id = $1', [departmentId])).rows[0];
  if (!dept) throw ApiError.notFound('Department not found.', 'DEPARTMENT_NOT_FOUND');
  const members = (await db.query(
    `SELECT u.platform_user_id, u.platform_user_name, u.platform_user_email, u.role,
            COALESCE(r.is_supervisory, false) AS is_manager
     FROM platform_department_members m
     JOIN platform_users u ON u.platform_user_id = m.platform_user_id AND u.platform_user_status = 'active'
                                    AND u.role <> 'super_admin'
     LEFT JOIN platform_roles r ON r.role_code = u.role
     WHERE m.department_id = $1 AND m.is_active = true
     ORDER BY LOWER(u.platform_user_name), u.platform_user_id`,
    [departmentId]
  )).rows;
  const ids = members.map((m) => m.platform_user_id);
  const assignments = ids.length
    ? (await db.query(
      `SELECT us.user_shift_id, us.platform_user_id, us.shift_id, s.shift_name, us.effective_from, us.effective_to
       FROM platform_user_shifts us JOIN platform_shifts s ON s.shift_id = us.shift_id
       WHERE us.platform_user_id = ANY($1::uuid[]) AND us.is_active = true
         AND (us.effective_to IS NULL OR us.effective_to >= $2::date)
       ORDER BY us.effective_from`,
      [ids, fromDate]
    )).rows
    : [];
  const byUser = new Map();
  for (const a of assignments) {
    if (!byUser.has(a.platform_user_id)) byUser.set(a.platform_user_id, []);
    byUser.get(a.platform_user_id).push(a);
  }
  return { dept, members: members.map((m) => ({ ...m, assignments: byUser.get(m.platform_user_id) || [] })) };
}

/** Ends/removes a person's assignments that overlap [fromDate, ∞). */
async function clearAssignmentsFrom(db, userId, fromDate) {
  await db.query(
    `DELETE FROM platform_user_shifts
     WHERE platform_user_id = $1 AND is_active = true AND effective_from >= $2::date`,
    [userId, fromDate]
  );
  await db.query(
    `UPDATE platform_user_shifts SET effective_to = $2::date - 1, updated_at = NOW()
     WHERE platform_user_id = $1 AND is_active = true
       AND effective_from < $2::date AND (effective_to IS NULL OR effective_to >= $2::date)`,
    [userId, fromDate]
  );
}

async function insertAssignment(db, userId, shiftId, fromDate, toDate = null) {
  const res = await db.query(
    `INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from, effective_to, is_active)
     VALUES ($1, $2, $3::date, $4::date, true) RETURNING user_shift_id`,
    [userId, shiftId, fromDate, toDate]
  );
  return res.rows[0].user_shift_id;
}

async function removeFromRotation(db, userIds) {
  if (!userIds.length) return;
  await db.query('DELETE FROM platform_shift_rotation_members WHERE platform_user_id = ANY($1::uuid[])', [userIds]);
}

// ── Distribute ──────────────────────────────────────────────────────────────

/**
 * Builds the distribution plan (no writes).
 * input: { department_id, shift_cycle: [shiftId...], manager_shift_id?, start_date, replace, overrides?: [{platform_user_id, shift_id}] }
 */
async function buildPlan(input, db = masterDb) {
  const cycle = [...new Set(input.shift_cycle || [])];
  if (!cycle.length) throw ApiError.badRequest('Choose at least one shift to distribute across.', 'NO_SHIFTS');
  const startDate = toDateStr(input.start_date);
  if (startDate < todayIst()) throw ApiError.badRequest('Start date cannot be in the past.', 'START_DATE_PAST');

  const overrideMap = new Map((input.overrides || []).map((o) => [o.platform_user_id, o.shift_id]));
  const shiftIds = [...new Set([...cycle, input.manager_shift_id, ...overrideMap.values()].filter(Boolean))];
  const shifts = await loadShifts(db, shiftIds);
  const { dept, members } = await loadDepartmentMembers(db, input.department_id, startDate);

  const managers = members.filter((m) => m.is_manager);
  const agents = members.filter((m) => !m.is_manager);
  const rows = [];

  const describe = (m, proposedShiftId) => {
    const current = m.assignments[0] || null;
    // An override of null means "don't change this person".
    const shiftId = overrideMap.has(m.platform_user_id) ? overrideMap.get(m.platform_user_id) : proposedShiftId;
    const onlySameShift = m.assignments.length === 1 && current && current.shift_id === shiftId
      && toDateStr(current.effective_from) <= startDate;
    let action;
    if (!shiftId) action = 'leave';
    else if (onlySameShift) action = 'unchanged';
    else if (m.assignments.length && !input.replace) action = 'skip';
    else action = m.assignments.length ? 'replace' : 'assign';
    return {
      platform_user_id: m.platform_user_id,
      platform_user_name: m.platform_user_name,
      platform_user_email: m.platform_user_email,
      role: m.role,
      is_manager: m.is_manager,
      current_shift_id: current?.shift_id || null,
      current_shift_name: current?.shift_name || null,
      shift_id: shiftId || null,
      shift_name: shiftId ? shifts.get(shiftId)?.shift_name : null,
      in_cycle: shiftId ? cycle.includes(shiftId) : false,
      action,
    };
  };

  agents.forEach((m, i) => rows.push(describe(m, cycle[i % cycle.length])));
  managers.forEach((m) => rows.push(describe(m, input.manager_shift_id || null)));

  const counts = {};
  for (const r of rows) {
    const effective = r.action === 'skip' ? r.current_shift_id : r.shift_id;
    if (!effective) continue;
    const name = r.action === 'skip' ? r.current_shift_name : r.shift_name;
    counts[name] = (counts[name] || 0) + 1;
  }

  return {
    department_id: dept.department_id,
    department_name: dept.department_name,
    start_date: startDate,
    rotate: Boolean(input.rotate),
    rotate_every_days: 7,
    shift_cycle: cycle.map((id) => ({ shift_id: id, shift_name: shifts.get(id).shift_name })),
    rows,
    counts,
    // Shifts in the cycle nobody will be on (e.g. 2 agents across 3 shifts).
    uncovered: cycle.map((id) => shifts.get(id).shift_name).filter((name) => !counts[name]),
    summary: {
      members: rows.length,
      to_assign: rows.filter((r) => r.action === 'assign' || r.action === 'replace').length,
      unchanged: rows.filter((r) => r.action === 'unchanged').length,
      skipped: rows.filter((r) => r.action === 'skip').length,
    },
  };
}

async function previewDistribution(input) {
  return buildPlan(input);
}

async function applyDistribution(auth, input) {
  const plan = await masterDb.withTransaction(async (client) => {
    const p = await buildPlan(input, client);
    for (const r of p.rows) {
      if (r.action !== 'assign' && r.action !== 'replace') continue;
      await clearAssignmentsFrom(client, r.platform_user_id, p.start_date);
      await insertAssignment(client, r.platform_user_id, r.shift_id, p.start_date);
    }

    // Rotation: replace the department's rotation (or stop it).
    const existing = (await client.query(
      'SELECT rotation_id FROM platform_shift_rotations WHERE department_id = $1 AND is_active', [p.department_id]
    )).rows[0];
    if (existing) {
      await client.query('DELETE FROM platform_shift_rotation_members WHERE rotation_id = $1', [existing.rotation_id]);
      await client.query('UPDATE platform_shift_rotations SET is_active = false WHERE rotation_id = $1', [existing.rotation_id]);
    }
    if (p.rotate) {
      const cycleIds = p.shift_cycle.map((s) => s.shift_id);
      const rotating = p.rows.filter((r) => r.in_cycle && r.action !== 'skip' && r.action !== 'leave');
      const rotationId = (await client.query(
        `INSERT INTO platform_shift_rotations (department_id, shift_cycle, anchor_date, rotate_every_days, created_by, last_reconciled_on)
         VALUES ($1, $2, $3::date, 7, $4, $3::date) RETURNING rotation_id`,
        [p.department_id, JSON.stringify(cycleIds), p.start_date, auth?.platformUserId || null]
      )).rows[0].rotation_id;
      await removeFromRotation(client, rotating.map((r) => r.platform_user_id));
      for (const r of rotating) {
        await client.query(
          'INSERT INTO platform_shift_rotation_members (rotation_id, platform_user_id, start_index) VALUES ($1, $2, $3)',
          [rotationId, r.platform_user_id, cycleIds.indexOf(r.shift_id)]
        );
      }
    }
    // People moved to a non-cycle shift (e.g. managers on General) never rotate.
    await removeFromRotation(client, p.rows.filter((r) => !r.in_cycle && (r.action === 'assign' || r.action === 'replace')).map((r) => r.platform_user_id));
    return p;
  });

  await audit({ auth }, 'SHIFTS_DISTRIBUTED', 'SHIFT_MANAGEMENT', 'DEPARTMENT', plan.department_id, {
    department_name: plan.department_name,
    start_date: plan.start_date,
    rotate_weekly: plan.rotate,
    counts: plan.counts,
    assigned: plan.summary.to_assign,
    skipped: plan.summary.skipped,
  });
  return plan;
}

// ── Rotation ────────────────────────────────────────────────────────────────

async function getRotation(departmentId, now = new Date()) {
  const rot = (await masterDb.query(
    `SELECT r.*, d.department_name FROM platform_shift_rotations r
     JOIN platform_departments d ON d.department_id = r.department_id
     WHERE r.department_id = $1 AND r.is_active`,
    [departmentId]
  )).rows[0];
  if (!rot) return null;
  const today = todayIst(now);
  const anchor = toDateStr(rot.anchor_date);
  const period = today < anchor ? 0 : Math.floor(daysBetween(anchor, today) / rot.rotate_every_days);
  const nextChange = today < anchor ? anchor : addDays(anchor, (period + 1) * rot.rotate_every_days);
  const shifts = (await masterDb.query('SELECT shift_id, shift_name FROM platform_shifts WHERE shift_id = ANY($1::uuid[])', [rot.shift_cycle])).rows;
  const nameOf = new Map(shifts.map((s) => [s.shift_id, s.shift_name]));
  const memberCount = (await masterDb.query('SELECT count(*)::int AS n FROM platform_shift_rotation_members WHERE rotation_id = $1', [rot.rotation_id])).rows[0].n;
  return {
    rotation_id: rot.rotation_id,
    department_id: rot.department_id,
    department_name: rot.department_name,
    shift_cycle: rot.shift_cycle.map((id) => ({ shift_id: id, shift_name: nameOf.get(id) || 'Deleted shift' })),
    anchor_date: anchor,
    rotate_every_days: rot.rotate_every_days,
    started: today >= anchor,
    next_change_on: nextChange,
    members: memberCount,
  };
}

async function stopRotation(auth, departmentId) {
  const rot = (await masterDb.query(
    'SELECT rotation_id FROM platform_shift_rotations WHERE department_id = $1 AND is_active', [departmentId]
  )).rows[0];
  if (!rot) throw ApiError.notFound('This department has no weekly rotation.', 'ROTATION_NOT_FOUND');
  await masterDb.withTransaction(async (client) => {
    await client.query('DELETE FROM platform_shift_rotation_members WHERE rotation_id = $1', [rot.rotation_id]);
    await client.query('UPDATE platform_shift_rotations SET is_active = false WHERE rotation_id = $1', [rot.rotation_id]);
  });
  await audit({ auth }, 'SHIFT_ROTATION_STOPPED', 'SHIFT_MANAGEMENT', 'DEPARTMENT', departmentId, {});
  return { stopped: true };
}

/**
 * Keeps every active rotation's assignments in line with the current period.
 * Idempotent and catches up after downtime (a missed change day is applied
 * from the start of the period it belongs to).
 */
async function reconcileRotations({ now = new Date(), db = masterDb } = {}) {
  const today = todayIst(now);
  const rotations = (await db.query('SELECT * FROM platform_shift_rotations WHERE is_active AND anchor_date <= $1::date', [today])).rows;
  const summary = { rotations: rotations.length, moved: 0 };

  for (const rot of rotations) {
    const cycle = rot.shift_cycle;
    const anchor = toDateStr(rot.anchor_date);
    const period = Math.floor(daysBetween(anchor, today) / rot.rotate_every_days);
    const periodStart = addDays(anchor, period * rot.rotate_every_days);
    const live = new Set((await db.query(
      'SELECT shift_id FROM platform_shifts WHERE shift_id = ANY($1::uuid[]) AND is_active', [cycle]
    )).rows.map((s) => s.shift_id));
    const members = (await db.query(
      'SELECT platform_user_id, start_index FROM platform_shift_rotation_members WHERE rotation_id = $1', [rot.rotation_id]
    )).rows;

    for (const m of members) {
      const expected = cycle[(m.start_index + period) % cycle.length];
      if (!live.has(expected)) continue; // shift deleted/deactivated: leave as is
      const current = (await db.query(
        `SELECT user_shift_id, shift_id, effective_from FROM platform_user_shifts
         WHERE platform_user_id = $1 AND is_active = true AND effective_from <= $2::date
           AND (effective_to IS NULL OR effective_to >= $2::date)
         ORDER BY effective_from DESC LIMIT 1`,
        [m.platform_user_id, today]
      )).rows[0];
      if (current && current.shift_id === expected) continue;

      await masterDb.withTransaction(async (client) => {
        if (current && toDateStr(current.effective_from) >= periodStart) {
          await client.query('UPDATE platform_user_shifts SET shift_id = $2, updated_at = NOW() WHERE user_shift_id = $1', [current.user_shift_id, expected]);
        } else {
          await clearAssignmentsFrom(client, m.platform_user_id, periodStart);
          await insertAssignment(client, m.platform_user_id, expected, periodStart);
        }
      });
      summary.moved += 1;
    }
    await db.query('UPDATE platform_shift_rotations SET last_reconciled_on = $2::date WHERE rotation_id = $1', [rot.rotation_id, today]);
  }
  return summary;
}

// ── Bulk assign ─────────────────────────────────────────────────────────────

async function bulkAssign(auth, shiftId, { user_ids: userIds, effective_from: from, effective_to: to = null, replace = true }) {
  const startDate = toDateStr(from);
  const shift = (await loadShifts(masterDb, [shiftId])).get(shiftId);
  const result = await masterDb.withTransaction(async (client) => {
    const users = (await client.query(
      `SELECT platform_user_id, platform_user_name, platform_user_status, role FROM platform_users WHERE platform_user_id = ANY($1::uuid[])`,
      [userIds]
    )).rows;
    const assigned = [];
    const skipped = [];
    for (const u of users) {
      if (u.role === 'super_admin') {
        skipped.push({ platform_user_id: u.platform_user_id, user_name: u.platform_user_name, reason: 'Super Admin is not put on shifts' });
        continue;
      }
      if (u.platform_user_status !== 'active') {
        skipped.push({ platform_user_id: u.platform_user_id, user_name: u.platform_user_name, reason: 'Inactive account' });
        continue;
      }
      const overlap = (await client.query(
        `SELECT s.shift_name FROM platform_user_shifts us JOIN platform_shifts s ON s.shift_id = us.shift_id
         WHERE us.platform_user_id = $1 AND us.is_active = true AND (us.effective_to IS NULL OR us.effective_to >= $2::date)
           AND ($3::date IS NULL OR us.effective_from <= $3::date) LIMIT 1`,
        [u.platform_user_id, startDate, to]
      )).rows[0];
      if (overlap && !replace) {
        skipped.push({ platform_user_id: u.platform_user_id, user_name: u.platform_user_name, reason: `Already on "${overlap.shift_name}"` });
        continue;
      }
      if (overlap) await clearAssignmentsFrom(client, u.platform_user_id, startDate);
      await insertAssignment(client, u.platform_user_id, shiftId, startDate, to);
      assigned.push({ platform_user_id: u.platform_user_id, user_name: u.platform_user_name });
    }
    await removeFromRotation(client, assigned.map((a) => a.platform_user_id));
    return { shift_id: shiftId, shift_name: shift.shift_name, assigned_count: assigned.length, skipped_count: skipped.length, assigned, skipped };
  });
  await audit({ auth }, 'SHIFT_BULK_ASSIGNED', 'SHIFT_MANAGEMENT', 'SHIFT', shiftId, {
    shift_name: result.shift_name, assigned: result.assigned_count, skipped: result.skipped_count, effective_from: startDate,
  });
  return result;
}

module.exports = {
  previewDistribution,
  applyDistribution,
  getRotation,
  stopRotation,
  reconcileRotations,
  bulkAssign,
  removeFromRotation,
  // exported for tests
  _internal: { buildPlan, addDays, daysBetween, todayIst },
};
