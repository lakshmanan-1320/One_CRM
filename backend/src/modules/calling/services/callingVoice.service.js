/**
 * src/modules/calling/services/callingVoice.service.js
 *
 * Core telephony controls: manual dial, hold/resume, DTMF keypad,
 * hangup, call outcome mapping and activity timeline logging.
 */

const ApiError = require('../../../common/errors/ApiError');
const callingRepository = require('../calling.repository');
const tcn = require('../tcn.client');
const {
  TERMINAL_STATUSES,
  reasonText,
  defaultReason,
  defaultEndedBy,
  fromSipCode,
} = require('../callOutcome');
const { toLocalNumber } = require('./callingCommon');
const { sessionContext, withTcn } = require('./callingAuth.service');
const callingNotification = require('./callingNotification.service');

/**
 * Manual dial: prepare -> scrub (DNC/time zone) -> start. Logged on Activities -> Calls.
 * By lead, or by a typed number - which must belong to a lead (as in the CRM guide).
 */
async function dial(tenantId, pool, userId, { leadId, phone, sessionSid }) {
  const ctx = await sessionContext(tenantId, userId);
  const { config, line, connection } = ctx;

  const lead = leadId ? await callingRepository.findLead(pool, leadId) : await callingRepository.findLeadByPhone(pool, phone);
  if (!lead) {
    throw leadId
      ? ApiError.notFound('Lead not found.', 'LEAD_NOT_FOUND')
      : ApiError.badRequest('Calls can only be made to numbers saved on a lead.', 'CALLING_UNKNOWN_NUMBER');
  }
  leadId = lead.lead_id;
  const phoneNumber = toLocalNumber(lead.phone, config.default_country_code);
  if (!phoneNumber) throw ApiError.badRequest("This lead's phone number can't be dialled. It needs 10 digits.", 'CALLING_INVALID_NUMBER');

  const sid = String(sessionSid || ctx.session.voice_session_sid);
  const logFailure = async (reason, status = 'failed') => {
    const failed = await callingRepository.insertCall(pool, {
      userId, leadId, phoneNumber, provider: 'tcn', lineId: line.line_id, status, endReason: reason, ended: true, endedBy: 'system',
    });
    await callingRepository.addCallEvent(pool, failed.call_id, 'ended', { status, reason }, 'system');
  };

  await withTcn(ctx, (cfg, token) => tcn.dialManualPrepare(cfg, token, { sessionSid: sid }));

  const processed = await withTcn(ctx, (cfg, token) => tcn.processManualDial(cfg, token, {
    agentSid: connection.agent_sid,
    callerId: line.caller_id,
    clientSid: line.client_sid,
    phoneNumber,
    countryCode: config.default_country_code,
    countrySid: config.country_sid,
  }));
  const scrubbed = processed?.scrubbedCall || processed || {};
  if (scrubbed.isDialValidationOk === false) {
    const reason = scrubbed.isDnclScrubOk === false ? 'This number is on the Do Not Call list.'
      : scrubbed.isTimeZoneScrubOk === false ? "It's outside the allowed calling hours for this number."
        : 'The phone service did not allow this number.';
    await logFailure(reason, 'blocked');
    throw ApiError.badRequest(reason, 'CALLING_NUMBER_BLOCKED');
  }
  if (!scrubbed.callSid) {
    await logFailure('The phone service did not return a call reference.');
    throw new ApiError(502, 'CALLING_DIAL_FAILED', 'The call could not be started. Please try again.');
  }

  try {
    await withTcn(ctx, (cfg, token) => tcn.manualDialStart(cfg, token, {
      sessionSid: sid,
      huntGroupSid: connection.hunt_group_sid || 0,
      callSid: scrubbed.callSid,
      agentSid: connection.agent_sid,
      taskGroupSid: scrubbed.taskGroupSid,
      callerId: line.caller_id,
      clientSid: line.client_sid,
      phoneNumber,
      countryCode: config.default_country_code,
      countrySid: config.country_sid,
    }));
  } catch (err) {
    await logFailure(err.message);
    throw err;
  }

  const call = await callingRepository.insertCall(pool, {
    userId, leadId, phoneNumber, provider: 'tcn', providerCallSid: String(scrubbed.callSid),
    lineId: line.line_id, status: 'initiated',
  });
  await callingRepository.addCallEvent(pool, call.call_id, 'dialing', { phone: phoneNumber, callerId: line.caller_id });
  return { call, callSid: String(scrubbed.callSid), sessionSid: sid, leadName: lead.name };
}

/** The caller's own open call log, or null (hold time is only tracked on these). */
async function ownOpenCall(pool, userId, callLogId) {
  if (!pool || !callLogId) return null;
  const call = await callingRepository.findCall(pool, callLogId, userId);
  return call && !TERMINAL_STATUSES.has(call.call_status) ? call : null;
}

async function hold(tenantId, pool, userId, { sessionSid, holdType, callLogId }) {
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.holdCall(cfg, token, { sessionSid, holdType }));
  const call = await ownOpenCall(pool, userId, callLogId);
  if (call) {
    await callingRepository.markHoldStarted(pool, call.call_id);
    await callingRepository.addCallEvent(pool, call.call_id, 'on_hold');
  }
  return { onHold: true };
}

async function resume(tenantId, pool, userId, { sessionSid, callId, callType, callLogId }) {
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid, callId, callType }));
  const call = await ownOpenCall(pool, userId, callLogId);
  if (call) {
    const holdSeconds = await callingRepository.markHoldEnded(pool, call.call_id);
    await callingRepository.addCallEvent(pool, call.call_id, 'resumed', { holdSeconds });
  }
  return { onHold: false };
}

async function keypad(tenantId, userId, { sessionSid, digit }) {
  const ctx = await sessionContext(tenantId, userId);
  const tone = digit === '*' ? 10 : digit === '#' ? 11 : Number(digit);
  await withTcn(ctx, (cfg, token) => tcn.playDtmf(cfg, token, { sessionSid, digit: tone }));
  return { sent: digit };
}

async function hangUp(tenantId, userId, { sessionSid, callSid }) {
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.disconnectCall(cfg, token, { sessionSid, callSid }));
  return { ended: true };
}

/**
 * Updates the caller's own call log from the softphone. Duration is always
 * worked out here from answered/ended times, never taken from the browser.
 */
async function updateCallResult(pool, userId, callId, { status, outcome, reason, endedBy, sipCode }, tenantId = null) {
  const call = await callingRepository.findCall(pool, callId, userId);
  if (!call) throw ApiError.notFound('Call not found.', 'CALL_NOT_FOUND');

  if (!status || TERMINAL_STATUSES.has(call.call_status)) {
    return callingRepository.updateCall(pool, callId, { outcome });
  }
  if (status === 'answered') {
    if (call.answered_at) return call;
    const updated = await callingRepository.updateCall(pool, callId, { status, answeredAt: new Date(), outcome });
    await callingRepository.addCallEvent(pool, callId, 'answered');
    return updated;
  }

  if (call.hold_started_at) await callingRepository.markHoldEnded(pool, callId);
  const endedAt = new Date();
  const answeredAt = call.answered_at ? new Date(call.answered_at) : null;

  // Never answered: the phone network's code says why (busy, invalid number ...).
  let finalStatus = status;
  let finalReason = reason;
  if (!answeredAt && ['completed', 'no_answer', 'failed'].includes(status)) {
    const fromSip = fromSipCode(sipCode);
    finalStatus = fromSip?.status || (status === 'completed' ? 'no_answer' : status);
    finalReason = fromSip?.reason || (status === 'completed' ? 'no_answer' : reason);
  }
  const who = endedBy || defaultEndedBy(finalStatus);
  finalReason = finalReason || defaultReason(finalStatus, who);
  const durationSeconds = answeredAt ? Math.max(0, Math.round((endedAt - answeredAt) / 1000)) : 0;

  const updated = await callingRepository.updateCall(pool, callId, {
    status: finalStatus,
    endedAt,
    durationSeconds,
    outcome: outcome || (['no_answer', 'busy'].includes(finalStatus) ? 'No Answer' : undefined),
    // Keep a reason set earlier (e.g. "Transferred to Priya").
    endReason: call.end_reason ? undefined : reasonText(finalReason),
    endedBy: who,
    sipCode: Number(sipCode) > 0 ? Number(sipCode) : undefined,
  });
  await callingRepository.addCallEvent(pool, callId, 'ended', {
    status: finalStatus, reason: call.end_reason || reasonText(finalReason), endedBy: who, ...(Number(sipCode) > 0 ? { sipCode: Number(sipCode) } : {}),
  });

  // If call ended unanswered / missed, trigger dynamic notifications
  if (['no_answer', 'missed', 'busy', 'failed'].includes(finalStatus) && !answeredAt && tenantId) {
    callingNotification.notifyMissedCall(tenantId, pool, { call: updated }).catch((err) => {
      console.warn('[Calling] notifyMissedCall warning:', err.message);
    });
  }

  return updated;
}

/** Everything that happened on one call, in order, for the call details screen. */
async function getCallTimeline(pool, callId) {
  const call = await callingRepository.findCallDetail(pool, callId);
  if (!call) throw ApiError.notFound('Call not found.', 'CALL_NOT_FOUND');
  const [events, transfers] = await Promise.all([
    callingRepository.listCallEvents(pool, callId),
    callingRepository.listCallTransfers(pool, callId),
  ]);
  const seconds = (from, to) => (from && to ? Math.max(0, Math.round((new Date(to) - new Date(from)) / 1000)) : null);
  return {
    call: {
      ...call,
      ring_seconds: seconds(call.started_at, call.answered_at || (call.duration_seconds ? null : call.ended_at)),
      talk_seconds: call.duration_seconds ?? 0,
      hold_seconds: call.hold_seconds ?? 0,
    },
    events,
    transfers,
  };
}

// ── Call Logs Analytics & Grid ──────────────────────────────────────────────

async function getCallLogs(tenantId, pool, query = {}) {
  const [listResult, kpi] = await Promise.all([
    callingRepository.listCallLogs(pool, tenantId, query, { page: query.page, limit: query.limit }),
    callingRepository.getCallLogsKpi(pool, tenantId, query),
  ]);

  return {
    calls: listResult.calls,
    kpi,
    pagination: listResult.pagination,
  };
}

async function getCallLogsFilterOptions(tenantId, pool, filters = {}) {
  return callingRepository.getCallLogsFilterOptions(pool, tenantId, filters);
}

async function bulkDownloadRecordings(tenantId, pool, body = {}) {
  const filters = { ...body, limit: 1000 };
  const result = await callingRepository.listCallLogs(pool, tenantId, filters, { page: 1, limit: 1000 });
  const recordings = result.calls
    .filter((c) => c.has_recording)
    .map((c) => ({
      id: c.id,
      startedAt: c.started_at,
      leadName: c.lead_name,
      leadCode: c.lead_code,
      telecaller: c.telecaller,
      recordingUrl: c.recording_url,
      recordingObjectKey: c.recording_object_key,
      downloadUrl: `/api/tenant/integrations/calling/calls/${c.id}/recording`,
    }));

  return {
    count: recordings.length,
    recordings,
  };
}

module.exports = {
  dial,
  ownOpenCall,
  hold,
  resume,
  keypad,
  hangUp,
  updateCallResult,
  getCallTimeline,
  getCallLogs,
  getCallLogsFilterOptions,
  bulkDownloadRecordings,
};

