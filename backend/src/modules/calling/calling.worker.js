/**
 * src/modules/calling/calling.worker.js
 *
 * Background job: downloads call recordings that TCN's webhook pointed to and
 * stores our own copy (retries with backoff), closes calls the softphone
 * stopped reporting on, and sends uploaded auto dialer lists to TCN. Same scheduling style as the email and SMS workers.
 */

const callingService = require('./calling.service');
const dialerService = require('./dialer.service');

const INTERVAL_MS = Number(process.env.CALL_RECORDING_INTERVAL_MS) || 30000;

let timer = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const { processed } = await callingService.processRecordingJobs();
    if (processed) console.log(`[CallingWorker] processed ${processed} recording(s)`);
    const { closed } = await callingService.closeStaleCalls();
    if (closed) console.log(`[CallingWorker] closed ${closed} unconfirmed call(s)`);
    const { sent } = await dialerService.processUploads();
    if (sent) console.log(`[CallingWorker] sent ${sent} number(s) to the auto dialer`);
  } catch (err) {
    console.error('[CallingWorker] cycle error:', err.message);
  } finally {
    running = false;
  }
}

function startCallingWorker() {
  if (timer) return;
  timer = setInterval(() => tick().catch(() => {}), INTERVAL_MS);
  console.log(`[CallingWorker] Started (recordings every ${INTERVAL_MS / 1000}s).`);
}

function stopCallingWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { startCallingWorker, stopCallingWorker };
