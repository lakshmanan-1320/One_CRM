/**
 * backend/src/modules/tickets/shiftHandover.cron.js
 *
 * Background worker: Shift Handover.
 *
 * Departments opt in via platform_departments.handover_policy:
 *   NONE        -> tickets stay with their assignee (default, legacy behaviour)
 *   URGENT_HIGH -> open Urgent/High tickets move when the assignee goes off shift
 *   ALL_OPEN    -> every open ticket moves
 *
 * A ticket moves only after its assignee has been off shift for the
 * department's handover_grace_minutes (overlap for a proper handover).
 * PENDING_CLIENT / RESOLVED / CLOSED tickets never move (their SLA is paused or done).
 */

const masterDb = require('../../infrastructure/masterDb');
const shiftsService = require('../platform/shifts/shifts.service');
const ticketsService = require('./tickets.service');

const MINUTE = 60 * 1000;
let intervalId = null;
let isProcessing = false;

async function findHandoverCandidates(db = masterDb) {
  const res = await db.query(
    `SELECT t.ticket_id, t.ticket_number, t.assigned_to, t.priority, t.department_id,
            d.handover_policy, d.handover_grace_minutes
     FROM platform_tickets t
     JOIN platform_departments d ON d.department_id = t.department_id AND d.is_active = true
     WHERE t.assigned_to IS NOT NULL
       AND t.status IN ('OPEN', 'IN_PROGRESS')
       AND d.handover_policy <> 'NONE'
       AND t.assignment_override = false  -- admin override: stays with the chosen person
       AND (d.handover_policy = 'ALL_OPEN' OR LOWER(t.priority) IN ('urgent', 'high'))
     ORDER BY t.created_at ASC
     LIMIT 200`
  );
  return res.rows;
}

/**
 * One handover cycle. `now` is injectable for tests.
 * @returns {Promise<{ checked: number, handed_over: number, no_coverage_alerts: number }>}
 */
async function processShiftHandovers({ now = new Date() } = {}) {
  const summary = { checked: 0, handed_over: 0, no_coverage_alerts: 0 };
  const candidates = await findHandoverCandidates();
  const dutyCache = new Map();
  const onDutyAt = async (userId, at) => {
    const key = `${userId}:${at.getTime()}`;
    if (!dutyCache.has(key)) dutyCache.set(key, Boolean((await shiftsService.isUserCurrentlyOnShift(userId, at))?.on_duty));
    return dutyCache.get(key);
  };

  for (const ticket of candidates) {
    summary.checked += 1;
    try {
      if (await onDutyAt(ticket.assigned_to, now)) continue;
      // Off shift long enough? (also off at now - grace => the shift ended at least `grace` minutes ago)
      const graceStart = new Date(now.getTime() - (Number(ticket.handover_grace_minutes) || 0) * MINUTE);
      if (await onDutyAt(ticket.assigned_to, graceStart)) continue;

      const result = await ticketsService.handoverTicket(ticket.ticket_id, { fromUserId: ticket.assigned_to, now });
      if (result.handed_over) {
        summary.handed_over += 1;
        console.log(`[ShiftHandoverCron] ${ticket.ticket_number} handed over to ${result.to_user_name} (assignee off shift).`);
      } else if (result.alerted) {
        summary.no_coverage_alerts += 1;
        console.warn(`[ShiftHandoverCron] ${ticket.ticket_number}: assignee off shift and nobody on duty; Super Admins alerted.`);
      }
    } catch (err) {
      console.error(`[ShiftHandoverCron] Error handling ${ticket.ticket_number}:`, err.message);
    }
  }
  return summary;
}

async function tick() {
  if (isProcessing) return;
  isProcessing = true;
  try {
    await processShiftHandovers();
  } catch (err) {
    console.error('[ShiftHandoverCron] cycle error:', err.message);
  } finally {
    isProcessing = false;
  }
}

function startShiftHandoverCron(intervalMs = 60000) {
  if (intervalId) return;
  console.log(`[ShiftHandoverCron] Background worker initialized (interval: ${intervalMs / 1000}s)`);
  setTimeout(() => tick().catch(() => {}), 10000);
  intervalId = setInterval(() => tick().catch(() => {}), intervalMs);
}

function stopShiftHandoverCron() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[ShiftHandoverCron] Background worker stopped.');
  }
}

module.exports = { startShiftHandoverCron, stopShiftHandoverCron, processShiftHandovers, findHandoverCandidates };
