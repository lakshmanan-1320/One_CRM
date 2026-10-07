/**
 * backend/src/modules/tickets/tickets.maintenance.js
 *
 * Maintenance service for automated ticket lifecycle operations.
 * Designed to be invoked by Hostinger Cron (via standalone Node script)
 * or by Super Admin via protected maintenance endpoint.
 */

const masterDb = require('../../infrastructure/masterDb');
const ticketsRepository = require('./tickets.repository');

/**
 * Automatically closes tickets that have remained in RESOLVED status
 * past the specified inactivity threshold (default: 72 hours).
 *
 * @param {object} options
 * @param {number} [options.hoursThreshold=72] - Inactivity window in hours
 * @param {boolean} [options.dryRun=false] - If true, lists eligible tickets without modifying DB
 * @returns {Promise<object>} Summary of maintenance execution
 */
async function autoCloseResolvedTickets(options = {}) {
  const hoursThreshold = Number(options.hoursThreshold) > 0 ? Number(options.hoursThreshold) : 72;
  const dryRun = Boolean(options.dryRun);

  // 1. Query all tickets currently in RESOLVED status older than the threshold
  const query = `
    SELECT ticket_id, ticket_number, tenant_id, subject, status, resolved_at
    FROM platform_tickets
    WHERE status = 'RESOLVED'
      AND resolved_at IS NOT NULL
      AND resolved_at <= NOW() - ($1 || ' hours')::interval
    ORDER BY resolved_at ASC
  `;

  const findRes = await masterDb.query(query, [hoursThreshold]);
  const eligibleTickets = findRes.rows;

  if (dryRun) {
    return {
      success: true,
      dryRun: true,
      hoursThreshold,
      totalEligible: eligibleTickets.length,
      closedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      eligibleTickets: eligibleTickets.map((t) => ({
        ticket_id: t.ticket_id,
        ticket_number: t.ticket_number,
        resolved_at: t.resolved_at,
      })),
      message: `[dry-run] Found ${eligibleTickets.length} ticket(s) eligible for auto-closure (threshold: ${hoursThreshold}h). No changes applied.`,
    };
  }

  const closedTickets = [];
  const skippedTickets = [];
  const errors = [];

  // 2. Process each ticket in its own isolated transaction
  for (const ticket of eligibleTickets) {
    try {
      const outcome = await masterDb.withTransaction(async (client) => {
        // Atomic status transition with race condition protection
        const updateRes = await client.query(
          `UPDATE platform_tickets
           SET
             status = 'CLOSED',
             closed_at = NOW(),
             updated_at = NOW()
           WHERE ticket_id = $1
             AND status = 'RESOLVED'
           RETURNING ticket_id, ticket_number, status, closed_at`,
          [ticket.ticket_id]
        );

        // If another process/client changed the status between SELECT and UPDATE, skip cleanly
        if (updateRes.rowCount === 0 || !updateRes.rows[0]) {
          return { skipped: true, ticket_id: ticket.ticket_id, ticket_number: ticket.ticket_number };
        }

        const closedTicket = updateRes.rows[0];

        // System Conversation Message with dynamic hours threshold
        const systemMessageText = `Ticket automatically closed after ${hoursThreshold} hours of client inactivity following resolution.`;
        await ticketsRepository.createMessage(client, {
          ticket_id: ticket.ticket_id,
          sender_type: 'system',
          sender_id: null,
          sender_name: 'System Automator',
          sender_email: null,
          message: systemMessageText,
          is_internal: false,
        });

        // System Activity Timeline entry with dynamic hours threshold
        await ticketsRepository.createActivity(client, {
          ticket_id: ticket.ticket_id,
          actor_type: 'system',
          actor_id: null,
          actor_name: 'System Automator',
          activity_type: 'TICKET_STATUS_CHANGED',
          details: {
            old_status: 'RESOLVED',
            new_status: 'CLOSED',
            trigger: 'AUTO_CLOSE_INACTIVITY',
            hours_inactive: hoursThreshold,
          },
        });

        return { closed: true, ticket: closedTicket };
      });

      if (outcome.closed) {
        closedTickets.push(outcome.ticket);
      } else if (outcome.skipped) {
        skippedTickets.push(outcome);
      }
    } catch (err) {
      console.error(`[ticket-maintenance] Failed to auto-close ticket ${ticket.ticket_number}:`, err);
      errors.push({
        ticket_id: ticket.ticket_id,
        ticket_number: ticket.ticket_number,
        error: err.message,
      });
    }
  }

  return {
    success: errors.length === 0,
    dryRun: false,
    hoursThreshold,
    totalEligible: eligibleTickets.length,
    closedCount: closedTickets.length,
    skippedCount: skippedTickets.length,
    failedCount: errors.length,
    closedTickets,
    skippedTickets,
    errors,
    message: `Processed ${eligibleTickets.length} eligible ticket(s): ${closedTickets.length} closed, ${skippedTickets.length} skipped (race condition), ${errors.length} failed.`,
  };
}

module.exports = {
  autoCloseResolvedTickets,
};
