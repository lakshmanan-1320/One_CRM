/**
 * backend/src/modules/platform/shifts/shiftRotation.cron.js
 *
 * Background worker: Weekly Shift Rotation.
 *
 * Moves each rotating member to the next shift in their department's cycle when
 * a new rotation period starts. Safe to run often (it only changes what is out
 * of line) and catches up after downtime.
 */

const { reconcileRotations } = require('./shiftDistribution.service');

let intervalId = null;
let isProcessing = false;

async function tick() {
  if (isProcessing) return;
  isProcessing = true;
  try {
    const summary = await reconcileRotations();
    if (summary.moved > 0) {
      console.log(`[ShiftRotationCron] Moved ${summary.moved} member(s) to their next shift.`);
    }
  } catch (err) {
    console.error('[ShiftRotationCron] cycle error:', err.message);
  } finally {
    isProcessing = false;
  }
}

function startShiftRotationCron(intervalMs = 15 * 60000) {
  if (intervalId) return;
  console.log(`[ShiftRotationCron] Background worker initialized (interval: ${intervalMs / 1000}s)`);
  setTimeout(() => tick().catch(() => {}), 15000);
  intervalId = setInterval(() => tick().catch(() => {}), intervalMs);
}

function stopShiftRotationCron() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[ShiftRotationCron] Background worker stopped.');
  }
}

module.exports = { startShiftRotationCron, stopShiftRotationCron };
