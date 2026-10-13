/**
 * backend/src/modules/platform/sla/sla.service.js
 *
 * Business logic service for Dynamic Platform SLA Configuration and Calculations.
 */

const ApiError = require('../../../common/errors/ApiError');
const slaRepository = require('./sla.repository');
const shiftsRepository = require('../shifts/shifts.repository');
const { getZonedTimeComponents } = require('../shifts/shifts.service');
const { audit } = require('../../../common/services/audit.service');

// In-memory cache of SLA policies for fast synchronous deadline computations
let cachedPolicies = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute TTL

/**
 * Hardcoded fallbacks in case database is temporarily unavailable during calculation.
 */
const DEFAULT_SLA_POLICY_MAP = {
  urgent: {
    priority: 'urgent',
    first_response_time_minutes: 30,
    resolution_time_minutes: 120,
    manager_grace_time_minutes: 60,
    use_business_hours: true,
  },
  high: {
    priority: 'high',
    first_response_time_minutes: 60,
    resolution_time_minutes: 240,
    manager_grace_time_minutes: 120,
    use_business_hours: true,
  },
  medium: {
    priority: 'medium',
    first_response_time_minutes: 240,
    resolution_time_minutes: 1440,
    manager_grace_time_minutes: 360,
    use_business_hours: true,
  },
  low: {
    priority: 'low',
    first_response_time_minutes: 480,
    resolution_time_minutes: 2880,
    manager_grace_time_minutes: 720,
    use_business_hours: true,
  },
};

/**
 * Invalidates the in-memory policy cache.
 */
function invalidateCache() {
  cachedPolicies = null;
  cacheTimestamp = 0;
}

/**
 * Retrieves all SLA policies, populating the cache if stale.
 *
 * @returns {Promise<Array<object>>}
 */
async function listPolicies() {
  const now = Date.now();
  if (cachedPolicies && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedPolicies;
  }

  const policies = await slaRepository.findAllPolicies();
  cachedPolicies = policies;
  cacheTimestamp = now;
  return policies;
}

/**
 * Retrieves a single SLA policy by priority.
 *
 * @param {string} priority
 * @returns {Promise<object>}
 */
async function getPolicy(priority) {
  const normalized = (priority || '').toLowerCase();
  const policy = await slaRepository.findPolicyByPriority(normalized);
  if (!policy) {
    throw ApiError.notFound(`SLA policy not found for priority '${priority}'`, 'SLA_POLICY_NOT_FOUND');
  }
  return policy;
}

/**
 * Updates an SLA policy by priority (Super Admin only).
 *
 * @param {string} priority
 * @param {object} payload
 * @param {object} authContext
 * @returns {Promise<object>}
 */
async function updatePolicy(priority, payload, authContext) {
  const normalized = (priority || '').toLowerCase();
  const existing = await slaRepository.findPolicyByPriority(normalized);
  if (!existing) {
    throw ApiError.notFound(`SLA policy not found for priority '${priority}'`, 'SLA_POLICY_NOT_FOUND');
  }

  const updated = await slaRepository.updatePolicy(normalized, payload);
  invalidateCache();

  // Audit trail logging
  if (authContext) {
    await audit(
      { auth: authContext },
      'SLA_POLICY_UPDATED',
      'platform_sla_policy',
      updated.policy_id,
      {
        priority: normalized,
        previous_first_response_minutes: existing.first_response_time_minutes,
        new_first_response_minutes: updated.first_response_time_minutes,
        previous_resolution_minutes: existing.resolution_time_minutes,
        new_resolution_minutes: updated.resolution_time_minutes,
        previous_manager_grace_minutes: existing.manager_grace_time_minutes,
        new_manager_grace_minutes: updated.manager_grace_time_minutes,
        use_business_hours: updated.use_business_hours,
      }
    ).catch((err) => console.error('[sla.service] Audit log failed:', err));
  }

  return updated;
}

/**
 * Resets all SLA policies to standard default values (Super Admin only).
 *
 * @param {object} authContext
 * @returns {Promise<Array<object>>}
 */
async function resetDefaults(authContext) {
  const policies = await slaRepository.resetToDefaults();
  invalidateCache();

  if (authContext) {
    await audit(
      { auth: authContext },
      'SLA_POLICIES_RESET_DEFAULTS',
      'platform_sla_policies',
      null,
      { reset_at: new Date().toISOString() }
    ).catch((err) => console.error('[sla.service] Audit log failed:', err));
  }

  return policies;
}

function parseTimeStr(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = String(timeStr).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function advanceToNextCalendarDayStart(currentDate, timezone, targetMinutesFromMidnight) {
  const zoned = getZonedTimeComponents(currentDate, timezone);
  const [curH, curM] = zoned.timeString.split(':').map(Number);
  const curMins = curH * 60 + curM;
  const minutesTillMidnight = 1440 - curMins;
  return new Date(currentDate.getTime() + (minutesTillMidnight + targetMinutesFromMidnight) * 60 * 1000);
}

function advanceToTimeToday(currentDate, timezone, targetMinutesFromMidnight) {
  const zoned = getZonedTimeComponents(currentDate, timezone);
  const [curH, curM] = zoned.timeString.split(':').map(Number);
  const curMins = curH * 60 + curM;
  if (curMins < targetMinutesFromMidnight) {
    return new Date(currentDate.getTime() + (targetMinutesFromMidnight - curMins) * 60 * 1000);
  } else {
    return advanceToNextCalendarDayStart(currentDate, timezone, targetMinutesFromMidnight);
  }
}

/**
 * Calculates a future Date by adding working business minutes, respecting shifts and weekends.
 * Outside working hours: pauses the countdown and resumes when working hours begin.
 *
 * @param {Date|string|number} startDate
 * @param {number} minutesToAdd
 * @param {object} [shift] - { start_time, end_time, timezone, working_days }
 * @returns {Date}
 */
function addBusinessMinutes(startDate, minutesToAdd, shift = null) {
  const timezone = shift?.timezone || 'Asia/Kolkata';
  const startTimeStr = shift?.start_time || '09:00:00';
  const endTimeStr = shift?.end_time || '18:00:00';
  const workingDays = (Array.isArray(shift?.working_days) ? shift.working_days : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
    .map((d) => String(d).toLowerCase());

  const startMins = parseTimeStr(startTimeStr);
  const endMins = parseTimeStr(endTimeStr);
  const isOvernight = startMins > endMins;

  let remainingMinutes = Math.max(0, Math.round(Number(minutesToAdd) || 0));
  let cursor = startDate instanceof Date ? new Date(startDate.getTime()) : new Date(startDate);

  if (remainingMinutes === 0) {
    return cursor;
  }

  // Safety guard against infinite loops (max 500 loop cycles)
  let loopCount = 0;
  const MAX_LOOPS = 500;

  while (remainingMinutes > 0 && loopCount < MAX_LOOPS) {
    loopCount++;
    const zoned = getZonedTimeComponents(cursor, timezone);
    const dayOfWeek = zoned.dayOfWeek.toLowerCase();
    const [curH, curM] = zoned.timeString.split(':').map(Number);
    const curMins = curH * 60 + curM;

    if (!isOvernight) {
      // Normal daytime shift (e.g., 09:00 - 18:00)
      const isWorkingDay = workingDays.includes(dayOfWeek);

      if (!isWorkingDay) {
        cursor = advanceToNextCalendarDayStart(cursor, timezone, startMins);
        continue;
      }

      if (curMins < startMins) {
        // Working day, but before shift starts -> advance to start of shift
        const diffMins = startMins - curMins;
        cursor = new Date(cursor.getTime() + diffMins * 60 * 1000);
        continue;
      }

      if (curMins >= endMins) {
        // Shift ended for today -> advance to start of next calendar day's shift
        cursor = advanceToNextCalendarDayStart(cursor, timezone, startMins);
        continue;
      }

      // Cursor is currently inside the active shift window
      const availableToday = endMins - curMins;
      if (remainingMinutes <= availableToday) {
        cursor = new Date(cursor.getTime() + remainingMinutes * 60 * 1000);
        remainingMinutes = 0;
        break;
      } else {
        cursor = new Date(cursor.getTime() + availableToday * 60 * 1000);
        remainingMinutes -= availableToday;
        cursor = advanceToNextCalendarDayStart(cursor, timezone, startMins);
      }
    } else {
      // Overnight shift (e.g., 22:00 - 06:00)
      const yesterdayDay = zoned.yesterdayDayOfWeek.toLowerCase();
      const inEvening = workingDays.includes(dayOfWeek) && curMins >= startMins;
      const inMorning = workingDays.includes(yesterdayDay) && curMins < endMins;

      if (inEvening) {
        const availableTillMidnight = 1440 - curMins;
        const availableInShift = availableTillMidnight + endMins;
        if (remainingMinutes <= availableInShift) {
          cursor = new Date(cursor.getTime() + remainingMinutes * 60 * 1000);
          remainingMinutes = 0;
          break;
        } else {
          cursor = new Date(cursor.getTime() + availableInShift * 60 * 1000);
          remainingMinutes -= availableInShift;
          cursor = advanceToTimeToday(cursor, timezone, startMins);
        }
      } else if (inMorning) {
        const availableInMorning = endMins - curMins;
        if (remainingMinutes <= availableInMorning) {
          cursor = new Date(cursor.getTime() + remainingMinutes * 60 * 1000);
          remainingMinutes = 0;
          break;
        } else {
          cursor = new Date(cursor.getTime() + availableInMorning * 60 * 1000);
          remainingMinutes -= availableInMorning;
          cursor = advanceToTimeToday(cursor, timezone, startMins);
        }
      } else {
        // Daytime off-duty period between shifts
        cursor = advanceToTimeToday(cursor, timezone, startMins);
      }
    }
  }

  return cursor;
}

/**
 * Calculates dynamic First Response and Resolution deadlines based on current active policy.
 * SLA deadlines strictly follow the configured business working hours and calendar.
 * Outside working hours, the SLA timer pauses and resumes when working hours begin again.
 *
 * @param {string} priority - 'urgent' | 'high' | 'medium' | 'low'
 * @param {Date} [startTime=new Date()]
 * @param {object} [options={}] - { shift, userId }
 * @returns {Promise<{
 *   first_response_due_at: Date,
 *   resolution_due_at: Date,
 *   manager_grace_time_minutes: number,
 *   use_business_hours: boolean,
 *   active_shift: object|null,
 *   policy: object
 * }>}
 */
async function calculateDynamicSlaDeadlines(priority, startTime = new Date(), options = {}) {
  const normalized = (priority || 'medium').toLowerCase();

  let policy = null;
  try {
    const all = await listPolicies();
    policy = all.find((p) => p.priority.toLowerCase() === normalized);
  } catch (err) {
    console.error('[sla.service] Error fetching SLA policies, using fallback:', err);
  }

  if (!policy) {
    policy = DEFAULT_SLA_POLICY_MAP[normalized] || DEFAULT_SLA_POLICY_MAP.medium;
  }

  // Resolve active shift schedule (passed shift > active platform shift > fallback)
  let activeShift = options.shift || null;
  if (!activeShift) {
    try {
      activeShift = await shiftsRepository.getDefaultActiveShift();
    } catch (err) {
      console.warn('[sla.service] Could not fetch default active shift, using standard business hours:', err.message);
    }
  }

  const frtMinutes = Number(policy.first_response_time_minutes) || 60;
  const resMinutes = Number(policy.resolution_time_minutes) || 240;
  const graceMinutes = Number(policy.manager_grace_time_minutes) || 60;

  // Compute shift-aware business hours deadlines
  const firstResponseDueAt = addBusinessMinutes(startTime, frtMinutes, activeShift);
  const resolutionDueAt = addBusinessMinutes(startTime, resMinutes, activeShift);

  return {
    first_response_due_at: firstResponseDueAt,
    resolution_due_at: resolutionDueAt,
    manager_grace_time_minutes: graceMinutes,
    use_business_hours: true,
    active_shift: activeShift
      ? {
          shift_id: activeShift.shift_id,
          shift_name: activeShift.shift_name,
          start_time: activeShift.start_time,
          end_time: activeShift.end_time,
          working_days: activeShift.working_days,
          timezone: activeShift.timezone,
        }
      : null,
    policy,
  };
}

module.exports = {
  listPolicies,
  getPolicy,
  updatePolicy,
  resetDefaults,
  addBusinessMinutes,
  calculateDynamicSlaDeadlines,
  invalidateCache,
};
