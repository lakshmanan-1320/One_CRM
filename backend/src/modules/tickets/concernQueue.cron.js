/**
 * backend/src/modules/tickets/concernQueue.cron.js
 *
 * Background Cron Job: Concern Queue Auto-Reassignment Worker.
 *
 * Purpose:
 *   Periodically re-evaluates unassigned / escalated tickets in the Super Admin Concern Queue.
 *   When:
 *     - An agent's shift begins (they transition from OFF_DUTY to ON_DUTY)
 *     - An agent resolves/closes active tickets (freeing up capacity)
 *   This worker automatically picks up waiting tickets and runs the Shift-Aware
 *   True Round Robin engine so tickets are assigned without requiring manual Super Admin action.
 */

const masterDb = require('../../infrastructure/masterDb');
const ticketsService = require('./tickets.service');

let intervalId = null;
let isProcessing = false;

/**
 * Scans the master database for unassigned tickets in the Concern Queue and re-attempts assignment.
 */
async function processConcernQueue() {
  if (isProcessing) {
    return; // Prevent overlapping runs if previous iteration is still executing
  }

  isProcessing = true;

  try {
    // Select open, unassigned, classified tickets (including escalated tickets)
    const res = await masterDb.query(
      `SELECT ticket_id, ticket_number, department_id, escalation_reason, created_at
       FROM platform_tickets
       WHERE assigned_to IS NULL
         AND department_id IS NOT NULL
         AND status = 'OPEN'
         AND needs_triage = false
       ORDER BY created_at ASC
       LIMIT 25`
    );

    if (res.rowCount === 0) {
      return;
    }

    console.log(`[ConcernQueueCron] Re-evaluating ${res.rowCount} unassigned/escalated ticket(s)...`);

    let assignedCount = 0;
    let stillWaitingCount = 0;

    for (const ticket of res.rows) {
      try {
        const result = await ticketsService.tryAutoAssignTicket(ticket.ticket_id);
        console.log(`[ConcernQueueCron] result for ${ticket.ticket_number}:`, result);
        if (result.success && !result.escalated) {
          assignedCount++;
          console.log(
            `[ConcernQueueCron] ✓ Ticket ${ticket.ticket_number} successfully assigned to ${result.assigned_to_name}`
          );
        } else {
          stillWaitingCount++;
        }
      } catch (err) {
        console.error(`[ConcernQueueCron] Error re-evaluating ticket ${ticket.ticket_number}:`, err.message);
      }
    }

    if (assignedCount > 0) {
      console.log(
        `[ConcernQueueCron] Cycle completed: ${assignedCount} ticket(s) assigned, ${stillWaitingCount} still awaiting available agent.`
      );
    }
  } catch (err) {
    console.error('[ConcernQueueCron] Error checking Concern Queue:', err.message);
  } finally {
    isProcessing = false;
  }
}

/**
 * Starts the periodic cron worker.
 *
 * @param {number} [intervalMs=60000] Default: 60 seconds (1 minute)
 */
function startConcernQueueCron(intervalMs = 60000) {
  if (intervalId) return;

  console.log(`[ConcernQueueCron] Background worker initialized (interval: ${intervalMs / 1000}s)`);

  // Initial delayed execution 5 seconds after startup
  setTimeout(() => {
    processConcernQueue().catch(() => {});
  }, 5000);

  intervalId = setInterval(() => {
    processConcernQueue().catch(() => {});
  }, intervalMs);
}

/**
 * Stops the periodic cron worker cleanly during graceful shutdown.
 */
function stopConcernQueueCron() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[ConcernQueueCron] Background worker stopped.');
  }
}

module.exports = {
  startConcernQueueCron,
  stopConcernQueueCron,
  processConcernQueue,
};
