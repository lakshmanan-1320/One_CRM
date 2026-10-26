/**
 * backend/src/modules/platform/sla/sla.service.js
 *
 * Business logic service for Dynamic Platform SLA Configuration and Calculations.
 */

const ApiError = require('../../../common/errors/ApiError');
const slaRepository = require('./sla.repository');
const shiftsRepository = require('../shifts/shifts.repository');
const slaCalendar = require('./slaCalendar');
const masterDb = require('../../../infrastructure/masterDb');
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

/**
 * Adds working minutes using a legacy shift object ({ start_time, end_time,
 * working_days, timezone }). Kept for compatibility; new code passes a ticket
 * calendar to slaCalendar.addWorkingMinutes directly.
 */
function addBusinessMinutes(startDate, minutesToAdd, shift = null) {
  return slaCalendar.addWorkingMinutes(startDate, minutesToAdd, slaCalendar.calendarFromShift(shift));
}

let businessHoursReady = false;
async function businessHoursTableExists(db) {
  if (businessHoursReady) return true;
  const res = await db.query("SELECT to_regclass('platform_business_hours') IS NOT NULL AS ok");
  businessHoursReady = Boolean(res.rows[0]?.ok);
  return businessHoursReady;
}

async function findPolicyCached(priority) {
  const normalized = (priority || 'medium').toLowerCase();
  try {
    const all = await listPolicies();
    const found = all.find((p) => p.priority.toLowerCase() === normalized);
    if (found) return found;
  } catch (err) {
    console.error('[sla.service] Error fetching SLA policies, using fallback:', err.message);
  }
  return DEFAULT_SLA_POLICY_MAP[normalized] || DEFAULT_SLA_POLICY_MAP.medium;
}

/**
 * Resolves the SLA calendar for a ticket:
 *   1. priority policy with use_business_hours = false  -> 24×7
 *   2. the department's support hours (if set and active)
 *   3. the default support hours calendar
 *   4. legacy fallback (newest active shift / Mon–Fri 09–18) if 045 not applied
 * Returns a snapshot suitable for platform_tickets.sla_calendar.
 */
async function resolveSlaCalendar({ priority, departmentId = null, policy = null, db = masterDb } = {}) {
  const effectivePolicy = policy || (await findPolicyCached(priority));
  if (effectivePolicy && effectivePolicy.use_business_hours === false) {
    return { ...slaCalendar.TWENTY_FOUR_SEVEN, name: `24×7 (${(priority || '').toLowerCase()} priority policy)` };
  }
  // Probe instead of catching: inside a transaction a failed query aborts the
  // whole transaction, so "table missing" must never be raised before 045.
  if (await businessHoursTableExists(db)) {
    if (departmentId) {
      const dept = await db.query(
        `SELECT bh.* FROM platform_departments d
         JOIN platform_business_hours bh ON bh.business_hours_id = d.business_hours_id AND bh.is_active = true
         WHERE d.department_id = $1`,
        [departmentId]
      );
      if (dept.rows[0]) return slaCalendar.snapshotOf(dept.rows[0]);
    }
    const def = await db.query(
      `SELECT * FROM platform_business_hours WHERE is_default = true AND is_active = true LIMIT 1`
    );
    if (def.rows[0]) return slaCalendar.snapshotOf(def.rows[0]);
  }
  const legacyShift = await shiftsRepository.getDefaultActiveShift().catch(() => null);
  return slaCalendar.calendarFromShift(legacyShift);
}

/** The ticket's stored calendar, or a freshly resolved one for pre-045 tickets. */
async function calendarForTicket(ticket, db = masterDb) {
  if (ticket?.sla_calendar) return ticket.sla_calendar;
  return resolveSlaCalendar({ priority: ticket?.priority, departmentId: ticket?.department_id, db });
}

/**
 * Calculates First Response / Resolution deadlines, at-risk moments (75% of
 * working time used) and the calendar snapshot for a ticket.
 *
 * @param {string} priority
 * @param {Date} [startTime]
 * @param {object} [options] - { departmentId, db }
 */
async function calculateDynamicSlaDeadlines(priority, startTime = new Date(), options = {}) {
  const policy = await findPolicyCached(priority);
  const calendar = await resolveSlaCalendar({ priority, departmentId: options.departmentId, policy, db: options.db });

  const frtMinutes = Number(policy.first_response_time_minutes) || 60;
  const resMinutes = Number(policy.resolution_time_minutes) || 240;
  const graceMinutes = Number(policy.manager_grace_time_minutes) || 60;

  return {
    first_response_due_at: slaCalendar.addWorkingMinutes(startTime, frtMinutes, calendar),
    resolution_due_at: slaCalendar.addWorkingMinutes(startTime, resMinutes, calendar),
    first_response_at_risk_at: slaCalendar.addWorkingMinutes(startTime, frtMinutes * 0.75, calendar),
    resolution_at_risk_at: slaCalendar.addWorkingMinutes(startTime, resMinutes * 0.75, calendar),
    manager_grace_time_minutes: graceMinutes,
    use_business_hours: !calendar.is_24x7,
    sla_calendar: calendar,
    policy,
  };
}

/**
 * Re-plans a paused SLA clock on resume: the WORKING minutes that were left at
 * pause time are re-applied from `now` on the ticket's calendar (wall-clock
 * remaining time would over-count nights and weekends).
 *
 * @returns {{ due_at: Date, at_risk_at: Date|null, status: 'ON_TRACK'|'AT_RISK'|'BREACHED' }}
 */
function replanPausedClock({ dueAt, pausedAt, now, targetMinutes, calendar }) {
  const remaining = slaCalendar.workingMinutesBetween(pausedAt, dueAt, calendar);
  if (remaining <= 0) return { due_at: new Date(now), at_risk_at: null, status: 'BREACHED' };
  const riskThreshold = 0.25 * targetMinutes;
  const due = slaCalendar.addWorkingMinutes(now, remaining, calendar);
  if (remaining <= riskThreshold) return { due_at: due, at_risk_at: new Date(now), status: 'AT_RISK' };
  return {
    due_at: due,
    at_risk_at: slaCalendar.addWorkingMinutes(now, remaining - riskThreshold, calendar),
    status: 'ON_TRACK',
  };
}

module.exports = {
  listPolicies,
  getPolicy,
  updatePolicy,
  resetDefaults,
  addBusinessMinutes,
  calculateDynamicSlaDeadlines,
  resolveSlaCalendar,
  calendarForTicket,
  replanPausedClock,
  findPolicyCached,
  invalidateCache,
};
