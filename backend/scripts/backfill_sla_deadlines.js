/**
 * backend/scripts/backfill_sla_deadlines.js
 *
 * Backfills first_response_due_at and resolution_due_at for existing tickets
 * that were created before the SLA policy engine was introduced.
 * Then runs the SLA watchdog monitor to evaluate breaches and at-risk statuses.
 */

require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const slaService = require('../src/modules/platform/sla/sla.service');
const { processSlaEvaluations } = require('../src/modules/tickets/slaMonitor.cron');

async function backfill() {
  console.log('[BackfillSLA] Starting SLA deadlines backfill for existing tickets...');

  try {
    // 1. Fetch tickets with NULL first_response_due_at
    const res = await masterDb.query(`
      SELECT ticket_id, ticket_number, priority, status, created_at, first_responded_at, resolved_at
      FROM platform_tickets
      WHERE first_response_due_at IS NULL
      ORDER BY created_at ASC
    `);

    console.log(`[BackfillSLA] Found ${res.rowCount} ticket(s) requiring SLA deadlines.`);

    let updatedCount = 0;
    for (const t of res.rows) {
      try {
        const priority = t.priority || 'medium';
        const createdDate = new Date(t.created_at);
        const deadlines = await slaService.calculateDynamicSlaDeadlines(priority, createdDate);

        if (deadlines.first_response_due_at && deadlines.resolution_due_at) {
          // If ticket was already resolved or closed, evaluate past compliance
          let frtStatus = 'ON_TRACK';
          let resStatus = 'ON_TRACK';

          if (t.first_responded_at) {
            frtStatus = new Date(t.first_responded_at) <= new Date(deadlines.first_response_due_at) ? 'FULFILLED' : 'BREACHED';
          }
          if (t.resolved_at) {
            resStatus = new Date(t.resolved_at) <= new Date(deadlines.resolution_due_at) ? 'FULFILLED' : 'BREACHED';
          }

          await masterDb.query(
            `UPDATE platform_tickets
             SET
               first_response_due_at = $1,
               resolution_due_at = $2,
               first_response_sla_status = CASE 
                 WHEN status IN ('RESOLVED', 'CLOSED') AND first_responded_at IS NOT NULL THEN $3
                 ELSE first_response_sla_status 
               END,
               resolution_sla_status = CASE 
                 WHEN status IN ('RESOLVED', 'CLOSED') AND resolved_at IS NOT NULL THEN $4
                 ELSE resolution_sla_status 
               END,
               updated_at = NOW()
             WHERE ticket_id = $5`,
            [
              deadlines.first_response_due_at,
              deadlines.resolution_due_at,
              frtStatus,
              resStatus,
              t.ticket_id,
            ]
          );
          updatedCount++;
        }
      } catch (err) {
        console.error(`[BackfillSLA] Error updating ticket ${t.ticket_number}:`, err.message);
      }
    }

    console.log(`[BackfillSLA] Successfully updated ${updatedCount} ticket(s) with dynamic SLA deadlines.`);

    // 2. Run an immediate evaluation cycle to trigger breaches and escalation watchdogs
    console.log('[BackfillSLA] Triggering SLA watchdog evaluation cycle...');
    await processSlaEvaluations();
    console.log('[BackfillSLA] SLA evaluation completed successfully.');

    process.exit(0);
  } catch (err) {
    console.error('[BackfillSLA] Fatal error:', err);
    process.exit(1);
  }
}

backfill();
