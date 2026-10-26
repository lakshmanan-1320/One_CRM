/**
 * backend/src/modules/tickets/slaMonitor.cron.js
 *
 * Background Cron Job: Hierarchy-Based SLA Watchdog Monitor.
 *
 * Runs periodically (default: every 60s) to evaluate SLA deadlines:
 *   1. First Response SLA Breaches:
 *      - Computes manager grace deadline: (first_response_due_at + manager_grace_time_minutes).
 *      - Escalates ticket to assigned employee's Reporting Manager (Level 1).
 *      - Sends reliable in-app & live socket notification to the Manager.
 *      - If no reporting manager is configured, escalates directly to Super Admin Concern Queue.
 *
 *   2. Manager Grace Expiration:
 *      - If manager does not intervene before manager_response_due_at, escalates ticket
 *        to Super Admin Concern Queue (Level 2).
 *      - Sends in-app & live socket notification to Super Admins.
 *
 *   3. Resolution SLA Breaches:
 *      - If total resolution deadline passes, marks status BREACHED and escalates directly
 *        to Super Admin Concern Queue (Level 2).
 *      - Notifies Super Admins and the Reporting Manager.
 *
 *   4. At-Risk Status Updates:
 *      - Tickets with < 25% remaining time transition to 'AT_RISK'.
 *
 * Idempotency & Safety:
 *   - Atomic conditional SQL updates ensure each escalation and notification triggers strictly ONCE.
 *   - Honors paused status (skips tickets in 'PENDING_CLIENT' / 'PAUSED').
 */

const masterDb = require('../../infrastructure/masterDb');
const ticketsRepository = require('./tickets.repository');
const slaRepository = require('../platform/sla/sla.repository');
const slaService = require('../platform/sla/sla.service');
const notificationsService = require('../notifications/notifications.service');
const ticketEmails = require('../email/ticketEmails');
const slaCalendar = require('../platform/sla/slaCalendar');
const { findOnDutyEscalationTarget } = require('./escalationTarget');

let intervalId = null;
let isProcessing = false;

/**
 * Executes a single evaluation cycle of all SLA rules.
 */
async function processSlaEvaluations() {
  if (isProcessing) {
    return; // Prevent overlapping runs
  }

  isProcessing = true;

  try {
    // 0. Load active SLA policies into a priority map
    const policiesList = await slaRepository.findAllPolicies();
    const policyMap = new Map();
    for (const p of policiesList) {
      if (p.is_active) {
        policyMap.set(p.priority.toLowerCase(), p);
      }
    }

    // Helper to get manager grace minutes for a given ticket priority
    const getManagerGraceMinutes = (priority) => {
      const p = policyMap.get((priority || 'medium').toLowerCase());
      return p ? p.manager_grace_time_minutes : 60;
    };

    // ── 1. EVALUATE FIRST RESPONSE BREACHES (Escalate to Reporting Manager) ──
    const frtBreaches = await ticketsRepository.findTicketsBreachingFirstResponse();
    if (frtBreaches.length > 0) {
      console.log(`[SlaMonitorCron] Found ${frtBreaches.length} ticket(s) breaching First Response SLA.`);

      for (const ticket of frtBreaches) {
        try {
          const graceMinutes = getManagerGraceMinutes(ticket.priority);

          // Grace period in working minutes on the ticket's own SLA calendar (24×7 or business hours)
          const calendar = await slaService.calendarForTicket(ticket);
          const managerResponseDueAt = slaCalendar.addWorkingMinutes(ticket.first_response_due_at, graceMinutes, calendar);

          // On-duty escalation: reporting manager -> senior in chain -> department supervisor
          const { target: manager, path: escalationPath } = await findOnDutyEscalationTarget({ ticket });

          if (manager) {
            // Case A: Reporting Manager exists -> Escalate to Manager (Level 1)
            // Transition + activity + email outbox commit atomically.
            const updated = await masterDb.withTransaction(async (tx) => {
              const won = await ticketsRepository.atomicEscalateToManager(tx, ticket.ticket_id, {
                managerId: manager.platform_user_id,
                managerResponseDueAt,
              });
              if (!won) return null;
              await ticketsRepository.createActivity(tx, {
                ticket_id: ticket.ticket_id,
                actor_type: 'system',
                actor_id: null,
                actor_name: 'SLA Watchdog',
                activity_type: 'SLA_FIRST_RESPONSE_BREACHED',
                details: {
                  first_response_due_at: ticket.first_response_due_at,
                  escalated_to_manager_id: manager.platform_user_id,
                  escalated_to_manager_name: manager.platform_user_name,
                  manager_response_due_at: managerResponseDueAt,
                  grace_minutes: graceMinutes,
                  escalation_path: escalationPath,
                },
              });
              await ticketEmails.slaManagerEscalation(tx, {
                ticket,
                manager,
                assignedUserName: ticket.assigned_user_name,
                graceMinutes,
              });
              return won;
            });

            // If atomic update returned a row, this tick won the transition (prevents duplicate alerts)
            if (updated) {

              // Dispatch real-time notification to Manager
              await notificationsService.notifySlaFirstResponseEscalatedToManager({
                ticket,
                managerUserId: manager.platform_user_id,
                assignedUserName: ticket.assigned_user_name,
                graceMinutes,
              });

              console.log(
                `[SlaMonitorCron] ⚠️ Ticket ${ticket.ticket_number} escalated to Manager ${manager.platform_user_name} (Grace: ${graceMinutes}m)`
              );
            }
          } else {
            // Case B: no reporting manager, or nobody in the chain/department is on duty
            // -> Escalate directly to Super Admin Concern Queue
            const noManagerReason = escalationPath === 'NO_ON_DUTY_MANAGER'
              ? 'SLA_FIRST_RESPONSE_BREACHED_NO_ON_DUTY_MANAGER'
              : 'SLA_FIRST_RESPONSE_BREACHED_NO_MANAGER';
            const updated = await masterDb.withTransaction(async (tx) => {
              const won = await ticketsRepository.atomicEscalateToSuperAdmin(tx, ticket.ticket_id, {
                escalationReason: noManagerReason,
                previousLevel: 0,
              });
              if (!won) return null;
              await ticketsRepository.createActivity(tx, {
                ticket_id: ticket.ticket_id,
                actor_type: 'system',
                actor_id: null,
                actor_name: 'SLA Watchdog',
                activity_type: 'SLA_FIRST_RESPONSE_BREACHED',
                details: {
                  reason: escalationPath === 'NO_ON_DUTY_MANAGER' ? 'NO_ON_DUTY_MANAGER' : 'NO_ACTIVE_REPORTING_MANAGER',
                  escalated_to: 'Super Admin Concern Queue',
                },
              });
              await ticketEmails.slaSuperAdminEscalation(tx, {
                ticket,
                reason: noManagerReason,
                deadline: ticket.first_response_due_at,
                assignedUserName: ticket.assigned_user_name,
              });
              return won;
            });

            if (updated) {

              await notificationsService.notifySlaSuperAdminEscalation({
                ticket,
                reason: noManagerReason,
                assignedUserName: ticket.assigned_user_name,
              });

              console.log(
                `[SlaMonitorCron] 🚨 Ticket ${ticket.ticket_number} has no manager; escalated directly to Super Admin Concern Queue.`
              );
            }
          }
        } catch (err) {
          console.error(`[SlaMonitorCron] Error processing FRT breach for ticket ${ticket.ticket_number}:`, err.message);
        }
      }
    }

    // ── 2. EVALUATE MANAGER GRACE EXPIRATIONS (Level 1 -> Level 2 Concern Queue) ──
    const graceExpiredTickets = await ticketsRepository.findTicketsWithExpiredManagerGrace();
    if (graceExpiredTickets.length > 0) {
      console.log(`[SlaMonitorCron] Found ${graceExpiredTickets.length} ticket(s) with expired Manager Grace.`);

      for (const ticket of graceExpiredTickets) {
        try {
          const updated = await masterDb.withTransaction(async (tx) => {
            const won = await ticketsRepository.atomicEscalateToSuperAdmin(tx, ticket.ticket_id, {
              escalationReason: 'SLA_MANAGER_GRACE_EXPIRED',
              previousLevel: 1,
            });
            if (!won) return null;
            await ticketsRepository.createActivity(tx, {
              ticket_id: ticket.ticket_id,
              actor_type: 'system',
              actor_id: null,
              actor_name: 'SLA Watchdog',
              activity_type: 'SLA_MANAGER_GRACE_EXPIRED',
              details: {
                manager_id: ticket.escalated_to_manager_id,
                manager_name: ticket.manager_user_name,
                manager_response_due_at: ticket.manager_response_due_at,
                escalated_to: 'Super Admin Concern Queue',
              },
            });
            await ticketEmails.slaSuperAdminEscalation(tx, {
              ticket,
              reason: 'SLA_MANAGER_GRACE_EXPIRED',
              deadline: ticket.manager_response_due_at,
              assignedUserName: ticket.assigned_user_name,
              managerUserName: ticket.manager_user_name,
            });
            return won;
          });

          // Strictly one alert
          if (updated) {

            await notificationsService.notifySlaSuperAdminEscalation({
              ticket,
              reason: 'SLA_MANAGER_GRACE_EXPIRED',
              assignedUserName: ticket.assigned_user_name,
              managerUserName: ticket.manager_user_name,
            });

            console.log(
              `[SlaMonitorCron] 🚨 Ticket ${ticket.ticket_number} manager grace expired; moved to Super Admin Concern Queue.`
            );
          }
        } catch (err) {
          console.error(`[SlaMonitorCron] Error expiring manager grace for ticket ${ticket.ticket_number}:`, err.message);
        }
      }
    }

    // ── 3. EVALUATE RESOLUTION SLA BREACHES (Direct to Super Admin Concern Queue) ──
    const resBreaches = await ticketsRepository.findTicketsBreachingResolution();
    if (resBreaches.length > 0) {
      console.log(`[SlaMonitorCron] Found ${resBreaches.length} ticket(s) breaching Resolution SLA.`);

      for (const ticket of resBreaches) {
        try {
          // Find manager if assigned agent exists to keep manager informed as well
          let manager = null;
          const updated = await masterDb.withTransaction(async (tx) => {
            const won = await ticketsRepository.atomicMarkResolutionBreached(tx, ticket.ticket_id);
            if (!won) return null;
            await ticketsRepository.createActivity(tx, {
              ticket_id: ticket.ticket_id,
              actor_type: 'system',
              actor_id: null,
              actor_name: 'SLA Watchdog',
              activity_type: 'SLA_RESOLUTION_BREACHED',
              details: {
                resolution_due_at: ticket.resolution_due_at,
                escalated_to: 'Super Admin Concern Queue',
              },
            });
            if (ticket.assigned_to) {
              manager = await ticketsRepository.findActiveReportingManager(tx, ticket.assigned_to);
            }
            await ticketEmails.slaSuperAdminEscalation(tx, {
              ticket,
              reason: 'SLA_RESOLUTION_BREACHED',
              deadline: ticket.resolution_due_at,
              assignedUserName: ticket.assigned_user_name,
              managerUserId: manager ? manager.platform_user_id : null,
              managerUserName: manager ? manager.platform_user_name : null,
            });
            return won;
          });

          if (updated) {

            await notificationsService.notifySlaSuperAdminEscalation({
              ticket,
              reason: 'SLA_RESOLUTION_BREACHED',
              assignedUserName: ticket.assigned_user_name,
              managerUserId: manager ? manager.platform_user_id : null,
              managerUserName: manager ? manager.platform_user_name : null,
            });

            console.log(
              `[SlaMonitorCron] 🚨 Ticket ${ticket.ticket_number} Resolution SLA breached; moved to Super Admin Concern Queue.`
            );
          }
        } catch (err) {
          console.error(`[SlaMonitorCron] Error processing resolution breach for ticket ${ticket.ticket_number}:`, err.message);
        }
      }
    }

    // ── 4. UPDATE AT_RISK STATUSES (< 25% remaining time) ──
    await ticketsRepository.updateAtRiskSlaStatuses(masterDb);
  } catch (err) {
    console.error('[SlaMonitorCron] Error during SLA evaluation cycle:', err.message);
  } finally {
    isProcessing = false;
  }
}

/**
 * Starts the periodic SLA watchdog cron worker.
 *
 * @param {number} [intervalMs=60000] Default: 60 seconds (1 minute)
 */
function startSlaMonitorCron(intervalMs = 60000) {
  if (intervalId) return;

  console.log(`[SlaMonitorCron] Background worker initialized (interval: ${intervalMs / 1000}s)`);

  // Initial delayed execution (10 seconds after startup)
  setTimeout(() => {
    processSlaEvaluations().catch(() => {});
  }, 10000);

  intervalId = setInterval(() => {
    processSlaEvaluations().catch(() => {});
  }, intervalMs);
}

/**
 * Stops the periodic SLA watchdog cron worker cleanly during graceful shutdown.
 */
function stopSlaMonitorCron() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[SlaMonitorCron] Background worker stopped.');
  }
}

module.exports = {
  startSlaMonitorCron,
  stopSlaMonitorCron,
  processSlaEvaluations,
};
