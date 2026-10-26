/**
 * backend/src/modules/platform/departments/departmentCoverage.service.js
 *
 * Coverage check: how many department members are on shift for each hour of
 * a week, versus the hours the department's support calendar promises.
 * A "gap" is a required hour with nobody on duty (tickets created then can't be
 * auto-assigned and their SLA keeps running if the calendar is 24×7).
 */

const masterDb = require('../../../infrastructure/masterDb');
const ApiError = require('../../../common/errors/ApiError');
const slaCalendar = require('../sla/slaCalendar');
const shiftsService = require('../shifts/shifts.service');
const shiftsRepository = require('../shifts/shifts.repository');

const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const pad = (n) => String(n).padStart(2, '0');
const label = (day) => day.slice(0, 3).replace(/^./, (c) => c.toUpperCase());

async function departmentCalendar(department) {
  if (department.business_hours_id) {
    const res = await masterDb.query(
      'SELECT * FROM platform_business_hours WHERE business_hours_id = $1 AND is_active = true',
      [department.business_hours_id]
    );
    if (res.rows[0]) return slaCalendar.snapshotOf(res.rows[0]);
  }
  const def = await shiftsService.getDefaultSupportHours();
  return def ? slaCalendar.snapshotOf(def) : slaCalendar.calendarFromShift(null);
}

/** Collapses consecutive gap hours of one day into "02:00–06:00" ranges. */
function gapRanges(day, hours) {
  const ranges = [];
  let start = null;
  hours.forEach((slot, h) => {
    const isGap = slot.required && slot.on_duty === 0;
    if (isGap && start === null) start = h;
    if ((!isGap || h === 23) && start !== null) {
      const end = isGap && h === 23 ? 24 : h;
      ranges.push({ day, from: `${pad(start)}:00`, to: `${pad(end % 24)}:00`, label: `${label(day)} ${pad(start)}:00–${pad(end % 24)}:00` });
      start = null;
    }
  });
  return ranges;
}

async function getDepartmentCoverage(departmentId, { at = new Date() } = {}) {
  const deptRes = await masterDb.query(
    'SELECT department_id, department_name, business_hours_id FROM platform_departments WHERE department_id = $1',
    [departmentId]
  );
  const department = deptRes.rows[0];
  if (!department) throw ApiError.notFound('Department not found', 'DEPARTMENT_NOT_FOUND');

  const calendar = await departmentCalendar(department);
  const defaultHours = await shiftsService.getDefaultSupportHours();
  const defaultCalendar = defaultHours ? slaCalendar.snapshotOf(defaultHours) : null;
  const tz = calendar.timezone;

  const members = (await masterDb.query(
    `SELECT m.platform_user_id, u.platform_user_name
     FROM platform_department_members m
     JOIN platform_users u ON u.platform_user_id = m.platform_user_id AND u.platform_user_status = 'active'
     WHERE m.department_id = $1 AND m.is_active = true`,
    [departmentId]
  )).rows;

  // Current week (Monday start) in the calendar's timezone.
  const now = slaCalendar.localParts(at.getTime(), tz);
  const todayUtc = Date.UTC(now.year, now.month - 1, now.day);
  const mondayUtc = todayUtc - ((WEEK.indexOf(now.weekday) + 7) % 7) * 86400000;
  const todayStr = `${now.year}-${pad(now.month)}-${pad(now.day)}`;

  // Each member's shift valid today (others follow the default support hours).
  const assignments = new Map();
  for (const m of members) {
    assignments.set(m.platform_user_id, await shiftsRepository.getUserActiveShiftAssignment(m.platform_user_id, todayStr));
  }

  const days = WEEK.map((day, i) => {
    const date = new Date(mondayUtc + i * 86400000);
    const [y, mo, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
    const hours = Array.from({ length: 24 }, (_, h) => {
      const instant = new Date(slaCalendar.localToInstant(y, mo, d, `${pad(h)}:30`, tz));
      let onDuty = 0;
      for (const m of members) {
        const shift = assignments.get(m.platform_user_id);
        const working = shift
          ? shiftsService.evaluateShiftDuty(shift, instant).on_duty
          : defaultCalendar ? slaCalendar.isWorkingTime(instant, defaultCalendar) : false;
        if (working) onDuty += 1;
      }
      return { hour: h, on_duty: onDuty, required: slaCalendar.isWorkingTime(instant, calendar) };
    });
    return { day, date: `${y}-${pad(mo)}-${pad(d)}`, hours };
  });

  const gaps = days.flatMap((d) => gapRanges(d.day, d.hours));
  return {
    department_id: department.department_id,
    department_name: department.department_name,
    calendar: { name: calendar.name, is_24x7: calendar.is_24x7, timezone: tz, description: slaCalendar.describeCalendar(calendar) },
    members_total: members.length,
    members_without_shift: members.filter((m) => !assignments.get(m.platform_user_id)).length,
    days,
    gaps,
    gap_hours: days.reduce((n, d) => n + d.hours.filter((s) => s.required && s.on_duty === 0).length, 0),
  };
}

module.exports = { getDepartmentCoverage };
