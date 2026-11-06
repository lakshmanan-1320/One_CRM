/**
 * src/modules/calling/services/callingRecording.service.js
 *
 * Call recording download worker queue, safe public IP validation,
 * local disk audio persistence, and secure audio streaming.
 */

const dns = require('dns').promises;
const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const ApiError = require('../../../common/errors/ApiError');
const callingRepository = require('../calling.repository');
const tcn = require('../tcn.client');
const { reasonText } = require('../callOutcome');
const { STALE_CALL_MINUTES, companyPool } = require('./callingCommon');

const RECORDINGS_DIR = path.join(__dirname, '../../../../uploads/call-recordings');
const RECORDING_BACKOFF_MS = [60e3, 5 * 60e3, 30 * 60e3, 2 * 3600e3];

/** SSRF guard: the URL comes from outside, so never fetch private addresses. */
async function isPublicUrl(raw) {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    const addresses = await dns.lookup(url.hostname, { all: true });
    return addresses.every(({ address }) => !(
      /^(10\.|127\.|0\.|169\.254\.|192\.168\.)/.test(address)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(address)
      || /^(::1|fc|fd|fe80)/i.test(address)
    ));
  } catch (_) {
    return false;
  }
}

function audioExtension(buffer, contentType = '') {
  const looksWav = buffer.subarray(0, 4).toString() === 'RIFF';
  const looksMp3 = buffer.subarray(0, 3).toString() === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('wav') || (!ct.includes('mp') && looksWav)) return looksWav ? 'wav' : null;
  if (ct.includes('mpeg') || ct.includes('mp3') || looksMp3) return looksMp3 ? 'mp3' : null;
  return looksWav ? 'wav' : null;
}

/**
 * Closes calls the softphone stopped reporting on (browser closed, crash) as
 * "not confirmed". Called by calling.worker.js; TCN's result can still fix them.
 */
async function closeStaleCalls() {
  let closed = 0;
  for (const tenantId of await callingRepository.listCallingTenantIds()) {
    try {
      const pool = await companyPool(tenantId);
      const rows = await callingRepository.closeStaleCalls(pool, { minutes: STALE_CALL_MINUTES, endReason: reasonText('app_closed') });
      for (const row of rows) {
        await callingRepository.addCallEvent(pool, row.call_id, 'closed_by_system', { reason: reasonText('app_closed') }, 'system');
      }
      closed += rows.length;
    } catch (err) {
      console.error('[calling] Could not close stale calls', { tenantId, error: err.message });
    }
  }
  return { closed };
}

/** Downloads due recordings and keeps our own copy. Called by calling.worker.js. */
async function processRecordingJobs() {
  const jobs = await callingRepository.claimRecordingJobs(5);
  for (const job of jobs) {
    try {
      if (!(await isPublicUrl(job.url))) throw new Error('Recording address is not public.');
      const { buffer, contentType } = await tcn.downloadRecording(job.url);
      const ext = audioExtension(buffer, contentType);
      if (!ext) throw new Error('TCN did not return audio.');
      const relative = `call-recordings/${job.tenant_id}/${job.call_id}.${ext}`;
      await fs.mkdir(path.join(RECORDINGS_DIR, job.tenant_id), { recursive: true });
      await fs.writeFile(path.join(RECORDINGS_DIR, job.tenant_id, `${job.call_id}.${ext}`), buffer);
      const pool = await companyPool(job.tenant_id);
      await callingRepository.setCallRecording(pool, job.call_id, relative);
      await callingRepository.addCallEvent(pool, job.call_id, 'recording_saved', {}, 'system');
      await callingRepository.finishRecordingJob(job.job_id, { done: true });
    } catch (err) {
      const retry = job.attempts < job.max_attempts;
      await callingRepository.finishRecordingJob(job.job_id, {
        error: err.message,
        retryAt: retry ? new Date(Date.now() + RECORDING_BACKOFF_MS[Math.min(job.attempts, RECORDING_BACKOFF_MS.length) - 1]) : null,
      });
      console.warn(`[calling] Recording for call ${job.call_id} failed (attempt ${job.attempts}): ${err.message}`);
    }
  }
  return { processed: jobs.length };
}

/** File to stream for a call's recording. */
async function getRecordingFile(pool, callId) {
  const call = await callingRepository.findCallById(pool, callId);
  if (!call) throw ApiError.notFound('Call not found.', 'CALL_NOT_FOUND');

  if (call.recording_object_key && call.recording_object_key.startsWith('call-recordings/')) {
    const filePath = path.join(RECORDINGS_DIR, call.recording_object_key.slice('call-recordings/'.length));
    if (path.resolve(filePath).startsWith(path.resolve(RECORDINGS_DIR)) && fsSync.existsSync(filePath)) {
      return { filePath, contentType: filePath.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg' };
    }
  }

  // If we have a recording_url, fetch on-demand so playback never fails
  if (call.recording_url) {
    try {
      const { buffer, contentType } = await tcn.downloadRecording(call.recording_url);
      const ext = audioExtension(buffer, contentType) || 'mp3';
      const tenantId = call.tenant_id || '0742cfb6-55cd-4d25-acdf-8fe65cd5129a';
      const relative = `call-recordings/${tenantId}/${call.call_id}.${ext}`;
      await fs.mkdir(path.join(RECORDINGS_DIR, tenantId), { recursive: true });
      const destPath = path.join(RECORDINGS_DIR, tenantId, `${call.call_id}.${ext}`);
      await fs.writeFile(destPath, buffer);
      await callingRepository.setCallRecording(pool, call.call_id, relative);
      return { filePath: destPath, contentType: ext === 'wav' ? 'audio/wav' : 'audio/mpeg' };
    } catch (err) {
      console.warn(`[calling] On-demand recording download failed: ${err.message}`);
    }
  }

  throw ApiError.notFound(call.recording_url ? 'The recording is still being saved. Please try again shortly.' : 'This call has no recording.', 'CALL_RECORDING_NOT_READY');
}

module.exports = {
  isPublicUrl,
  audioExtension,
  closeStaleCalls,
  processRecordingJobs,
  getRecordingFile,
};

