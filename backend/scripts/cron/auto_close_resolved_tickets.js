#!/usr/bin/env node
/**
 * backend/scripts/cron/auto_close_resolved_tickets.js
 *
 * Standalone cron runner for ticket maintenance.
 * Suitable for direct invocation by Hostinger Cron, system crontab, or manual CLI.
 *
 * Usage:
 *   node scripts/cron/auto_close_resolved_tickets.js
 *   node scripts/cron/auto_close_resolved_tickets.js --dry-run
 *   node scripts/cron/auto_close_resolved_tickets.js --hours=24
 *   AUTO_CLOSE_RESOLVED_HOURS=1 node scripts/cron/auto_close_resolved_tickets.js
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { autoCloseResolvedTickets } = require('../../src/modules/tickets/tickets.maintenance');
const masterDb = require('../../src/infrastructure/masterDb');

function getTimestamp() {
  return new Date().toISOString().replace('T', ' ').substring(0, 19);
}

function parseCliArgs() {
  const args = process.argv.slice(2);
  let dryRun = false;
  let hoursThreshold = Number(process.env.AUTO_CLOSE_RESOLVED_HOURS) || 72;

  for (const arg of args) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--hours=')) {
      const parsed = parseFloat(arg.split('=')[1]);
      if (!isNaN(parsed) && parsed > 0) {
        hoursThreshold = parsed;
      }
    }
  }

  return { dryRun, hoursThreshold };
}

async function run() {
  const { dryRun, hoursThreshold } = parseCliArgs();

  console.log(`[${getTimestamp()}] [ticket-cron] ========================================`);
  console.log(`[${getTimestamp()}] [ticket-cron] Auto-Close Inactive Resolved Tickets Job`);
  console.log(`[${getTimestamp()}] [ticket-cron] Inactivity threshold: ${hoursThreshold} hour(s)`);
  console.log(`[${getTimestamp()}] [ticket-cron] Execution mode: ${dryRun ? 'DRY-RUN (Simulated)' : 'PRODUCTION'}`);
  console.log(`[${getTimestamp()}] [ticket-cron] ========================================`);

  try {
    const result = await autoCloseResolvedTickets({ hoursThreshold, dryRun });

    if (dryRun) {
      console.log(`[${getTimestamp()}] [ticket-cron] Found ${result.totalEligible} eligible ticket(s).`);
      if (result.eligibleTickets.length > 0) {
        result.eligibleTickets.forEach((t) => {
          console.log(`[${getTimestamp()}] [ticket-cron]   - [SIMULATED] ${t.ticket_number} (Resolved at: ${t.resolved_at})`);
        });
      }
      console.log(`[${getTimestamp()}] [ticket-cron] Dry run completed. Zero changes made.`);
    } else {
      console.log(`[${getTimestamp()}] [ticket-cron] Eligible tickets found: ${result.totalEligible}`);
      if (result.closedTickets.length > 0) {
        result.closedTickets.forEach((t) => {
          console.log(`[${getTimestamp()}] [ticket-cron]   ✓ Closed ticket ${t.ticket_number} (closed_at: ${t.closed_at})`);
        });
      }
      if (result.skippedTickets.length > 0) {
        result.skippedTickets.forEach((s) => {
          console.log(`[${getTimestamp()}] [ticket-cron]   ⚠ Skipped ticket ${s.ticket_number} (status changed mid-process)`);
        });
      }
      if (result.errors.length > 0) {
        result.errors.forEach((e) => {
          console.error(`[${getTimestamp()}] [ticket-cron]   ✗ Error on ${e.ticket_number}: ${e.error}`);
        });
      }

      console.log(`[${getTimestamp()}] [ticket-cron] Execution Summary: ${result.closedCount} closed, ${result.skippedCount} skipped, ${result.failedCount} failed.`);
    }

    await masterDb.shutdown();
    process.exit(result.failedCount > 0 ? 1 : 0);
  } catch (fatalErr) {
    console.error(`[${getTimestamp()}] [ticket-cron] Fatal error in maintenance job:`, fatalErr);
    try {
      await masterDb.shutdown();
    } catch (_) {}
    process.exit(1);
  }
}

run();
