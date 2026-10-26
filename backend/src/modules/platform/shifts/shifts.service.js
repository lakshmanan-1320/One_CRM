/**
 * src/modules/platform/shifts/shifts.service.js
 *
 * Business logic for dynamic Shift Management and real-time Duty Status engine.
 */

const shiftsRepository = require('./shifts.repository');
const masterDb = require('../../../infrastructure/masterDb');
const slaCalendar = require('../sla/slaCalendar');

// Default support hours cache (users without an assigned shift follow it).
const DEFAULT_HOURS_TTL_MS = 60 * 1000;
let defaultHoursCache = { row: undefined, at: 0 };

async function getDefaultSupportHours() {
  if (defaultHoursCache.row !== undefined && Date.now() - defaultHoursCache.at < DEFAULT_HOURS_TTL_MS) {
    return defaultHoursCache.row;
  }
  let row = null;
  // Probe (never raise) so callers inside a transaction are not aborted before migration 045.
  const exists = await masterDb.query("SELECT to_regclass('platform_business_hours') IS NOT NULL AS ok");
  if (exists.rows[0]?.ok) {
    const res = await masterDb.query(
      'SELECT * FROM platform_business_hours WHERE is_default = true AND is_active = true LIMIT 1'
    );
    row = res.rows[0] || null;
  }
  defaultHoursCache = { row, at: Date.now() };
  return row;
}

function invalidateDefaultSupportHoursCache() {
  defaultHoursCache = { row: undefined, at: 0 };
}

/**
 * Helper to compute timezone-adjusted date, time, weekday, and yesterday's weekday.
 */
function getZonedTimeComponents(date, timeZone = 'Asia/Kolkata') {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  let hour = map.hour === '24' ? '00' : map.hour;
  const timeString = `${hour}:${map.minute}:${map.second}`;
  const dateString = `${map.year}-${map.month}-${map.day}`;
  const dayOfWeek = map.weekday;

  // Compute yesterday in target timezone
  const yesterdayDate = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  const yParts = formatter.formatToParts(yesterdayDate);
  const yMap = {};
  for (const p of yParts) {
    yMap[p.type] = p.value;
  }
  const yesterdayDateString = `${yMap.year}-${yMap.month}-${yMap.day}`;
  const yesterdayDayOfWeek = yMap.weekday;

  return {
    timeString,
    dateString,
    dayOfWeek,
    yesterdayDateString,
    yesterdayDayOfWeek,
  };
}

/**
 * Evaluates whether a given shift record is ON_DUTY at the given reference date.
 *
 * `portion` limits an overnight shift to one side of midnight:
 *   'all'           - both (the shift record alone decides)
 *   'today'         - only the part that starts today (the assignment dated today)
 *   'post_midnight' - only the part carried over from yesterday (yesterday's assignment)
 * so when a person's shift changes (e.g. weekly rotation) each date's assignment
 * only counts for its own hours.
 */
function evaluateShiftDuty(shift, referenceDate = new Date(), { portion = 'all' } = {}) {
  if (!shift) {
    return { on_duty: false, status: 'OFF_DUTY', reason: 'NO_SHIFT' };
  }

  const isShiftActive = shift.shift_is_active !== undefined ? shift.shift_is_active : shift.is_active;
  if (!isShiftActive) {
    return {
      on_duty: false,
      status: 'OFF_DUTY',
      reason: 'SHIFT_INACTIVE',
    };
  }

  const timezone = shift.timezone || 'Asia/Kolkata';
  const {
    timeString,
    dateString,
    dayOfWeek,
    yesterdayDayOfWeek,
  } = getZonedTimeComponents(referenceDate, timezone);

  const startTime = shift.start_time; // format "HH:mm:ss"
  const endTime = shift.end_time;     // format "HH:mm:ss"
  const workingDays = (Array.isArray(shift.working_days) ? shift.working_days : []).map((d) => String(d).toLowerCase());
  const currentDay = String(dayOfWeek).toLowerCase();
  const yesterdayDay = String(yesterdayDayOfWeek).toLowerCase();

  const isOvernight = startTime > endTime;

  let isOnDuty = false;

  if (isOvernight) {
    // 1. Overnight Shift:
    // Evening portion: Today is a working day AND time >= startTime
    const isEveningPortion = portion !== 'post_midnight' && workingDays.includes(currentDay) && timeString >= startTime;
    // Post-midnight portion: Yesterday was a working day AND time < endTime
    const isPostMidnightPortion = portion !== 'today' && workingDays.includes(yesterdayDay) && timeString < endTime;

    isOnDuty = isEveningPortion || isPostMidnightPortion;
  } else {
    // 2. Daytime Shift (startTime < endTime):
    // Today is a working day AND startTime <= time < endTime
    isOnDuty =
      portion !== 'post_midnight' &&
      workingDays.includes(currentDay) &&
      timeString >= startTime &&
      timeString < endTime;
  }

  return {
    on_duty: isOnDuty,
    status: isOnDuty ? 'ON_DUTY' : 'OFF_DUTY',
    shift: {
      shift_id: shift.shift_id,
      shift_name: shift.shift_name,
      shift_code: shift.shift_code,
      start_time: startTime,
      end_time: endTime,
      timezone,
      is_overnight: isOvernight,
      working_days: workingDays,
    },
    shift_local_time: timeString,
    shift_local_date: dateString,
    shift_local_day: dayOfWeek,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// SHIFT MASTER OPERATIONS
// ─────────────────────────────────────────────────────────────────────────────

async function listShifts({ includeInactive = true, search = '' } = {}) {
  return shiftsRepository.listShifts({ includeInactive, search });
}

async function getShiftById(shiftId) {
  const shift = await shiftsRepository.findShiftById(shiftId);
  if (!shift) {
    const error = new Error('Shift not found');
    error.status = 404;
    error.code = 'SHIFT_NOT_FOUND';
    throw error;
  }
  return shift;
}

async function createShift(payload) {
  // 1. Check uniqueness of shift_code
  const existing = await shiftsRepository.findShiftByCode(payload.shift_code);
  if (existing) {
    const error = new Error(`Shift code "${payload.shift_code}" is already in use`);
    error.status = 409;
    error.code = 'DUPLICATE_SHIFT_CODE';
    throw error;
  }

  // 2. Create in DB
  return shiftsRepository.createShift(payload);
}

async function updateShift(shiftId, payload) {
  const shift = await getShiftById(shiftId);

  // If shift_code is changing, check uniqueness
  if (payload.shift_code && payload.shift_code !== shift.shift_code) {
    const existing = await shiftsRepository.findShiftByCode(payload.shift_code);
    if (existing) {
      const error = new Error(`Shift code "${payload.shift_code}" is already in use`);
      error.status = 409;
      error.code = 'DUPLICATE_SHIFT_CODE';
      throw error;
    }
  }

  return shiftsRepository.updateShift(shiftId, payload);
}

async function toggleShiftStatus(shiftId, isActive) {
  await getShiftById(shiftId);
  return shiftsRepository.updateShiftStatus(shiftId, isActive);
}

async function deleteShift(shiftId) {
  const shift = await getShiftById(shiftId);

  // Check if historical employee assignments exist
  const assignmentCount = await shiftsRepository.countShiftAssignments(shiftId);
  if (assignmentCount > 0) {
    const error = new Error(
      `Shift "${shift.shift_name}" cannot be deleted because ${assignmentCount} historical employee assignment(s) exist. Deactivate the shift instead to preserve history.`
    );
    error.status = 400;
    error.code = 'SHIFT_HAS_ASSIGNMENTS';
    throw error;
  }

  return shiftsRepository.deleteShift(shiftId);
}

// ─────────────────────────────────────────────────────────────────────────────
// SHIFT MEMBERS & ASSIGNMENT OPERATIONS
// ─────────────────────────────────────────────────────────────────────────────

async function listShiftMembers(shiftId, { includeInactive = true } = {}) {
  await getShiftById(shiftId);
  const members = await shiftsRepository.listShiftMembers(shiftId, { includeInactive });

  // Attach dynamic duty status for each member
  const now = new Date();
  return Promise.all(
    members.map(async (member) => {
      const duty = await isUserCurrentlyOnShift(member.platform_user_id, now);
      return {
        ...member,
        current_duty_status: duty.status,
        is_on_duty: duty.on_duty,
      };
    })
  );
}

async function listAvailableUsers(shiftId) {
  await getShiftById(shiftId);
  return shiftsRepository.listAvailableUsersForShift(shiftId);
}

/** A manual change takes the person out of their department's weekly rotation. */
async function leaveRotation(userId) {
  await masterDb.query('DELETE FROM platform_shift_rotation_members WHERE platform_user_id = $1', [userId]);
}

async function assignMemberToShift(shiftId, payload) {
  const shift = await getShiftById(shiftId);
  if (!shift.is_active) {
    const error = new Error('Cannot assign employees to an inactive shift');
    error.status = 400;
    error.code = 'SHIFT_INACTIVE';
    throw error;
  }

  // Verify platform user exists and is active
  const { rows: users } = await masterDb.query(
    'SELECT platform_user_id, platform_user_name, platform_user_status, role FROM platform_users WHERE platform_user_id = $1',
    [payload.platform_user_id]
  );
  if (!users[0]) {
    const error = new Error('Platform user not found');
    error.status = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }
  if (users[0].role === 'super_admin') {
    const error = new Error('Super Admin is not put on shifts');
    error.status = 400;
    error.code = 'SUPER_ADMIN_NOT_ASSIGNABLE';
    throw error;
  }
  if (users[0].platform_user_status !== 'active') {
    const error = new Error('Cannot assign inactive platform user to a shift');
    error.status = 400;
    error.code = 'USER_INACTIVE';
    throw error;
  }

  // Prevent overlapping active shift assignments
  const conflicts = await shiftsRepository.findConflictingUserShifts(
    payload.platform_user_id,
    payload.effective_from,
    payload.effective_to || null
  );

  if (conflicts.length > 0) {
    const conflict = conflicts[0];
    const toStr = conflict.effective_to ? conflict.effective_to : 'Indefinite';
    const error = new Error(
      `Employee already has an active assignment to shift "${conflict.shift_name}" (${conflict.effective_from} to ${toStr}) overlapping with the requested period.`
    );
    error.status = 400;
    error.code = 'OVERLAPPING_SHIFT_ASSIGNMENT';
    throw error;
  }

  const created = await shiftsRepository.createUserShift({
    platform_user_id: payload.platform_user_id,
    shift_id: shiftId,
    effective_from: payload.effective_from,
    effective_to: payload.effective_to || null,
    is_active: payload.is_active !== undefined ? payload.is_active : true,
  });
  await leaveRotation(payload.platform_user_id);

  return shiftsRepository.findUserShiftById(created.user_shift_id);
}

async function updateMemberAssignment(shiftId, userShiftId, payload) {
  const assignment = await shiftsRepository.findUserShiftById(userShiftId);
  if (!assignment || assignment.shift_id !== shiftId) {
    const error = new Error('Shift member assignment not found');
    error.status = 404;
    error.code = 'ASSIGNMENT_NOT_FOUND';
    throw error;
  }

  const nextEffectiveFrom = payload.effective_from || assignment.effective_from;
  const nextEffectiveTo = payload.effective_to !== undefined ? payload.effective_to : assignment.effective_to;
  const nextIsActive = payload.is_active !== undefined ? payload.is_active : assignment.is_active;

  // If assignment is active or being activated, check for overlaps excluding current record
  if (nextIsActive) {
    const conflicts = await shiftsRepository.findConflictingUserShifts(
      assignment.platform_user_id,
      nextEffectiveFrom,
      nextEffectiveTo,
      userShiftId
    );

    if (conflicts.length > 0) {
      const conflict = conflicts[0];
      const toStr = conflict.effective_to ? conflict.effective_to : 'Indefinite';
      const error = new Error(
        `Employee already has another active assignment to shift "${conflict.shift_name}" (${conflict.effective_from} to ${toStr}) overlapping with the updated period.`
      );
      error.status = 400;
      error.code = 'OVERLAPPING_SHIFT_ASSIGNMENT';
      throw error;
    }
  }

  await shiftsRepository.updateUserShift(userShiftId, {
    effective_from: nextEffectiveFrom,
    effective_to: nextEffectiveTo,
    is_active: nextIsActive,
  });
  await leaveRotation(assignment.platform_user_id);

  return shiftsRepository.findUserShiftById(userShiftId);
}

async function removeMemberAssignment(shiftId, userShiftId) {
  const assignment = await shiftsRepository.findUserShiftById(userShiftId);
  if (!assignment || assignment.shift_id !== shiftId) {
    const error = new Error('Shift member assignment not found');
    error.status = 404;
    error.code = 'ASSIGNMENT_NOT_FOUND';
    throw error;
  }

  const deleted = await shiftsRepository.deleteUserShift(userShiftId);
  await leaveRotation(assignment.platform_user_id);
  return deleted;
}

// ─────────────────────────────────────────────────────────────────────────────
// REAL-TIME DUTY ENGINE (REUSABLE CORE)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Evaluates whether an employee is currently ON_DUTY or OFF_DUTY.
 * Dynamically checks:
 *   Current date/time + Assigned shift + Working days + Shift timezone + Effective dates
 *
 * @param {string} userId - platform_user_id
 * @param {Date} [referenceDate=new Date()]
 * @returns {Promise<object>}
 */
async function isUserCurrentlyOnShift(userId, referenceDate = new Date()) {
  // 1. Fetch user active shift assignment valid on referenceDate
  // Convert referenceDate to candidate date strings
  const tempZoned = getZonedTimeComponents(referenceDate, 'Asia/Kolkata');
  const todayDateStr = tempZoned.dateString;
  const yesterdayDateStr = tempZoned.yesterdayDateString;

  // Today's assignment covers today's hours; yesterday's covers only the part of
  // an overnight shift that runs past midnight (they differ on a shift-change day).
  const todayAssignment = await shiftsRepository.getUserActiveShiftAssignment(userId, todayDateStr);
  const yesterdayAssignment = await shiftsRepository.getUserActiveShiftAssignment(userId, yesterdayDateStr);
  const carryOver = yesterdayAssignment && yesterdayAssignment.start_time > yesterdayAssignment.end_time
    ? yesterdayAssignment
    : null;

  let assignment = todayAssignment || carryOver;
  let dutyOverride = null;
  if (todayAssignment || carryOver) {
    const carried = carryOver ? evaluateShiftDuty(carryOver, referenceDate, { portion: 'post_midnight' }) : null;
    if (carried?.on_duty) {
      assignment = carryOver;
      dutyOverride = carried;
    } else if (todayAssignment) {
      dutyOverride = evaluateShiftDuty(todayAssignment, referenceDate, { portion: 'today' });
    } else {
      dutyOverride = carried;
    }
  }

  // Fallback: users without an assigned shift follow the DEFAULT SUPPORT HOURS
  // (not "the newest shift", so creating e.g. a Night shift cannot change them).
  if (!assignment) {
    const defaultHours = await getDefaultSupportHours();
    if (defaultHours) {
      const calendar = slaCalendar.snapshotOf(defaultHours);
      const onDuty = slaCalendar.isWorkingTime(referenceDate, calendar);
      return {
        on_duty: onDuty,
        status: onDuty ? 'ON_DUTY' : 'OFF_DUTY',
        reason: 'DEFAULT_SUPPORT_HOURS',
        platform_user_id: userId,
        evaluated_at: referenceDate.toISOString(),
        shift: {
          shift_id: null,
          shift_name: `${calendar.name} (default support hours)`,
          shift_code: null,
          timezone: calendar.timezone,
          is_overnight: false,
          working_days: calendar.is_24x7 ? slaCalendar.DAYS : [...new Set(calendar.schedule.map((r) => r.day))],
        },
      };
    }
  }

  // Legacy fallback (before migration 045): newest active platform shift
  if (!assignment) {
    const defaultShift = await shiftsRepository.getDefaultActiveShift();
    if (defaultShift) {
      assignment = {
        ...defaultShift,
        platform_user_id: userId,
        platform_user_name: "Platform Member",
        platform_user_email: "",
        effective_from: null,
        effective_to: null,
      };
    }
  }

  if (!assignment) {
    return {
      on_duty: false,
      status: 'OFF_DUTY',
      platform_user_id: userId,
      reason: 'NO_ACTIVE_SHIFT',
      evaluated_at: referenceDate.toISOString(),
      shift: null,
    };
  }

  // Evaluate duty on this shift
  const duty = dutyOverride || evaluateShiftDuty(assignment, referenceDate);

  return {
    ...duty,
    platform_user_id: userId,
    platform_user_name: assignment.platform_user_name,
    platform_user_email: assignment.platform_user_email,
    effective_from: assignment.effective_from,
    effective_to: assignment.effective_to,
    evaluated_at: referenceDate.toISOString(),
  };
}

/**
 * Returns all platform users who are currently ON_DUTY at referenceDate.
 * Optionally filtered by departmentId or shiftId.
 *
 * @param {object} [options]
 * @param {string} [options.departmentId]
 * @param {string} [options.shiftId]
 * @param {Date} [options.referenceDate=new Date()]
 * @returns {Promise<Array>}
 */
async function getOnDutyUsers({ departmentId, shiftId, referenceDate = new Date() } = {}) {
  const tempZoned = getZonedTimeComponents(referenceDate, 'Asia/Kolkata');
  const todays = await shiftsRepository.getAllActiveShiftAssignmentsOnDate(tempZoned.dateString);
  const yesterdays = await shiftsRepository.getAllActiveShiftAssignmentsOnDate(tempZoned.yesterdayDateString);

  // Yesterday's overnight shifts count only after midnight; today's only for today's hours.
  const candidates = [
    ...yesterdays.filter((a) => a.start_time > a.end_time).map((a) => ({ asgn: a, portion: 'post_midnight' })),
    ...todays.map((a) => ({ asgn: a, portion: 'today' })),
  ];

  const onDutyUsers = [];
  const seen = new Set();

  for (const { asgn, portion } of candidates) {
    if (shiftId && asgn.shift_id !== shiftId) {
      continue;
    }
    if (departmentId && asgn.department_id !== departmentId) {
      continue;
    }
    const key = `${asgn.platform_user_id}:${asgn.department_id || ''}`;
    if (seen.has(key)) {
      continue;
    }

    const duty = evaluateShiftDuty(asgn, referenceDate, { portion });
    if (duty.on_duty) {
      seen.add(key);
      onDutyUsers.push({
        platform_user_id: asgn.platform_user_id,
        platform_user_name: asgn.platform_user_name,
        platform_user_email: asgn.platform_user_email,
        department_id: asgn.department_id,
        department_name: asgn.department_name,
        shift: duty.shift,
        shift_local_time: duty.shift_local_time,
        shift_local_day: duty.shift_local_day,
        status: 'ON_DUTY',
      });
    }
  }

  return onDutyUsers;
}

/**
 * List departments for shift assignment dropdown.
 */
async function listDepartmentsForShiftAssignment() {
  return shiftsRepository.listDepartmentsForShiftAssignment();
}

/**
 * List members of a department with their shift assignments.
 */
async function listDepartmentMembersForShift(departmentId) {
  return shiftsRepository.listDepartmentMembersForShift(departmentId);
}

/**
 * Bulk assign department members to a shift.
 * Validates active shift and skips members with overlapping active shifts.
 */
async function assignDepartmentToShift(shiftId, payload) {
  const shift = await getShiftById(shiftId);
  if (!shift.is_active) {
    const error = new Error('Cannot assign employees to an inactive shift');
    error.status = 400;
    error.code = 'SHIFT_INACTIVE';
    throw error;
  }

  const members = await shiftsRepository.listDepartmentMembersForShift(payload.department_id);
  if (members.length === 0) {
    return {
      total_count: 0,
      assigned_count: 0,
      skipped_count: 0,
      assigned: [],
      skipped: [],
    };
  }

  const targetMembers =
    payload.user_ids && Array.isArray(payload.user_ids) && payload.user_ids.length > 0
      ? members.filter((m) => payload.user_ids.includes(m.platform_user_id))
      : members;

  const assigned = [];
  const skipped = [];

  for (const member of targetMembers) {
    const conflicts = await shiftsRepository.findConflictingUserShifts(
      member.platform_user_id,
      payload.effective_from,
      payload.effective_to || null
    );

    if (conflicts.length > 0) {
      const conflict = conflicts[0];
      skipped.push({
        platform_user_id: member.platform_user_id,
        user_name: member.platform_user_name,
        email: member.platform_user_email,
        reason: `Overlaps with active shift "${conflict.shift_name}" (${conflict.effective_from} to ${conflict.effective_to || 'Indefinite'})`,
      });
      continue;
    }

    const created = await shiftsRepository.createUserShift({
      platform_user_id: member.platform_user_id,
      shift_id: shiftId,
      effective_from: payload.effective_from,
      effective_to: payload.effective_to || null,
      is_active: payload.is_active !== undefined ? payload.is_active : true,
    });

    assigned.push({
      user_shift_id: created.user_shift_id,
      platform_user_id: member.platform_user_id,
      user_name: member.platform_user_name,
      email: member.platform_user_email,
    });
  }

  return {
    total_count: targetMembers.length,
    assigned_count: assigned.length,
    skipped_count: skipped.length,
    assigned,
    skipped,
  };
}

/**
 * Fetch organization-wide roster with user, department, current shift, and dynamic duty status.
 */
async function getRoster(filters = {}) {
  const roster = await shiftsRepository.getRosterData(filters);
  const now = new Date();

  // Same duty check as ticket routing (handles overnight shifts on shift-change days).
  const results = await Promise.all(roster.map(async (item) => {
    if (!item.shift_id) {
      return {
        ...item,
        current_duty_status: 'UNASSIGNED',
        is_on_duty: false,
      };
    }

    const duty = await isUserCurrentlyOnShift(item.platform_user_id, now);
    return {
      ...item,
      current_duty_status: duty.status,
      is_on_duty: duty.on_duty,
      shift_local_time: duty.shift_local_time,
      shift_local_day: duty.shift_local_day,
    };
  }));

  if (filters.dutyStatus && filters.dutyStatus !== 'ALL') {
    const filterUpper = filters.dutyStatus.toUpperCase();
    return results.filter((r) => r.current_duty_status === filterUpper);
  }

  return results;
}

module.exports = {
  getDefaultSupportHours,
  invalidateDefaultSupportHoursCache,
  getZonedTimeComponents,
  evaluateShiftDuty,
  listShifts,
  getShiftById,
  createShift,
  updateShift,
  toggleShiftStatus,
  deleteShift,
  listShiftMembers,
  listAvailableUsers,
  assignMemberToShift,
  updateMemberAssignment,
  removeMemberAssignment,
  isUserCurrentlyOnShift,
  getOnDutyUsers,
  listDepartmentsForShiftAssignment,
  listDepartmentMembersForShift,
  assignDepartmentToShift,
  getRoster,
};
