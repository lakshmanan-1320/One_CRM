/**
 * src/modules/calling/services/callingInbound.service.js
 *
 * Inbound PBX calls, auto-dialer connect callbacks, caller lookup,
 * TCN call result webhooks, and extension routing.
 */

const crypto = require('crypto');
const ApiError = require('../../../common/errors/ApiError');
const secretBox = require('../../../common/utils/secretBox');
const callingRepository = require('../calling.repository');
const dialerService = require('../dialer.service');
const dialerRepository = require('../dialer.repository');
const tcn = require('../tcn.client');
const {
  TERMINAL_STATUSES,
  reasonText,
  defaultReason,
  defaultEndedBy,
  fromProviderResult,
} = require('../callOutcome');
const { companyPool } = require('./callingCommon');
const { sessionContext, withTcn } = require('./callingAuth.service');

/** Fields TCN uses for the caller's number on an INBOUND call. */
const INBOUND_KEYS = ['callerId', 'ani', 'callerAni', 'callerPhone', 'callerNumber', 'fromNumber', 'from', 'cid', 'caller'];
const IGNORED_LABELS = /^(incoming|unknown|anonymous|private|restricted)$/i;

const pick = (body, keys) => keys.map((k) => body?.[k]).find((v) => v !== undefined && v !== null && v !== '');

/**
 * getclientinfodata's callerId / phoneNumber swap meaning with the call type,
 * but its rows[] label themselves - prefer the dialled phone row.
 */
function customerFromRows(body) {
  const rows = Array.isArray(body?.rows) ? body.rows : [];
  const hit = rows.find((r) => r.isPhone && r.dialedNumber && r.fieldValue) || rows.find((r) => r.isPhone && r.fieldValue);
  return hit ? String(hit.fieldValue) : null;
}

function firstNumber(body, keys) {
  const value = keys.map((key) => body?.[key]).find((v) => (typeof v === 'string' || typeof v === 'number') && String(v).trim());
  return value && !IGNORED_LABELS.test(String(value)) ? String(value) : null;
}

/** TCN result text or code -> call status (kept for callers that only need the status). */
function mapResult(raw, talkSeconds, options) {
  return fromProviderResult(raw, talkSeconds, options).status;
}

/** An incoming ring (SIP or PBX popup) or an auto dialer connect: logged straight away. */
async function registerIncoming(tenantId, pool, userId, { source, phone, busy }) {
  const ctx = await sessionContext(tenantId, userId);
  const lead = phone ? await callingRepository.findLeadByPhone(pool, phone) : null;
  const connected = source === 'dialer';
  const call = await callingRepository.insertCall(pool, {
    userId,
    leadId: lead?.lead_id,
    phoneNumber: phone ? String(phone).replace(/[^\d+]/g, '') : null,
    direction: 'inbound',
    provider: 'tcn',
    lineId: ctx.line.line_id,
    status: busy ? 'missed' : connected ? 'answered' : 'ringing',
    answered: connected,
    ended: Boolean(busy),
    endReason: busy ? reasonText('agent_busy') : null,
    endedBy: busy ? 'system' : null,
  });
  if (busy) {
    await callingRepository.addCallEvent(pool, call.call_id, 'ended', { status: 'missed', reason: reasonText('agent_busy'), endedBy: 'system' });
  } else {
    await callingRepository.addCallEvent(pool, call.call_id, connected ? 'answered' : 'ringing', { source });
  }
  return call;
}

async function ownOpenCall(pool, userId, callId) {
  if (!pool || !callId) return null;
  const call = await callingRepository.findCall(pool, callId, userId);
  return call && !TERMINAL_STATUSES.has(call.call_status) ? call : null;
}

/** Accept is always agentpbxapprovecall, even when the ring came by SIP. */
async function acceptIncoming(tenantId, pool, userId, { sessionSid, callId }) {
  const ctx = await sessionContext(tenantId, userId);
  const approved = await withTcn(ctx, (cfg, token) => tcn.approveCall(cfg, token, { sessionSid }));
  const callSid = approved?.callSid ?? approved?.callId ?? approved?.p3CallSid ?? approved?.taskCallSid ?? null;
  const phone = firstNumber(approved, INBOUND_KEYS);
  if (await ownOpenCall(pool, userId, callId)) {
    await callingRepository.updateCall(pool, callId, { status: 'answered', answeredAt: new Date() });
    await callingRepository.addCallEvent(pool, callId, 'answered');
    if (callSid || phone) await callingRepository.setCallParty(pool, callId, { providerCallSid: callSid && String(callSid), phoneNumber: phone });
  }
  return { accepted: true, callSid: callSid && String(callSid) };
}

/** Decline (agent) or missed (caller hung up / nobody answered in time). */
async function declineIncoming(tenantId, pool, userId, { sessionSid, callId, missed, reason }) {
  if (!missed) {
    const ctx = await sessionContext(tenantId, userId);
    await withTcn(ctx, (cfg, token) => tcn.rejectCall(cfg, token, { sessionSid }));
  }
  if (await ownOpenCall(pool, userId, callId)) {
    const status = missed ? 'missed' : 'rejected';
    const why = reasonText(missed ? reason || 'not_picked' : 'agent_declined');
    const endedBy = missed ? (reason === 'caller_hung_up' ? 'customer' : 'system') : 'agent';
    await callingRepository.updateCall(pool, callId, { status, endedAt: new Date(), durationSeconds: 0, endReason: why, endedBy });
    await callingRepository.addCallEvent(pool, callId, 'ended', { status, reason: why, endedBy });
  }
  return { declined: true };
}

/**
 * Who is calling: agentgetconnectedparty -> getclientinfodata (with its callType)
 * -> fallback with the session id -> agentgetcalldetail. Matches a lead by the
 * last 10 digits and fills the call log.
 */
async function lookupCaller(tenantId, pool, userId, { sessionSid, callId }) {
  const ctx = await sessionContext(tenantId, userId);
  const safe = (fn) => withTcn(ctx, fn).catch(() => null);

  let phone = null;
  let callSid = null;
  let taskSid = 0;
  let callType = 'INBOUND';

  const party = await safe((cfg, token) => tcn.getConnectedParty(cfg, token, { sessionSid }));
  if (party) {
    callSid = party.callSid ?? party.call_sid ?? party.callId ?? party.p3CallSid ?? null;
    taskSid = Number(party.taskSid ?? party.task_sid ?? 0);
    callType = String(party.callType ?? party.call_type ?? 'INBOUND').toUpperCase();
    phone = firstNumber(party, INBOUND_KEYS);
  }

  const info = async (cs, ts) => {
    const body = await safe((cfg, token) => tcn.getClientInfoData(cfg, token, { callSid: cs, callType, taskSid: ts }));
    if (!body) return null;
    return customerFromRows(body) || (callType === 'INBOUND' ? firstNumber(body, INBOUND_KEYS) : firstNumber(body, ['phoneNumber']));
  };
  if (!phone && callSid) phone = await info(callSid, taskSid);
  if (!phone) phone = await info(sessionSid, 0);
  if (!phone) {
    const detail = await safe((cfg, token) => tcn.getCallDetail(cfg, token, { sessionSid }));
    const detailSid = detail?.callSid ?? detail?.call_sid ?? null;
    if (detailSid) { callSid = callSid || detailSid; phone = await info(detailSid, 0); }
  }

  const lead = phone ? await callingRepository.findLeadByPhone(pool, phone) : null;
  const ownCall = callId ? await callingRepository.findCall(pool, callId, userId) : null;
  const campaignId = phone && callType === 'OUTBOUND'
    ? await dialerService.recordCallResult(pool, {
      phone, leadId: lead?.lead_id, callId: ownCall?.call_id, callStatus: 'answered', countAttempt: false,
    }).catch(() => null)
    : null;
  const campaign = campaignId ? await dialerRepository.findCampaign(pool, campaignId).catch(() => null) : null;
  if (ownCall && (phone || callSid)) {
    await callingRepository.setCallParty(pool, callId, {
      leadId: lead?.lead_id, phoneNumber: phone, providerCallSid: callSid && String(callSid), campaignId,
    });
  }
  return {
    phone,
    name: lead?.name || null,
    leadId: lead?.lead_id || null,
    callSid: callSid && String(callSid),
    callType,
    campaign: campaign ? { campaignId: campaign.campaign_id, name: campaign.name } : null,
  };
}

/**
 * TCN sends the line's webhook secret in one of several places - including a
 * body field literally named "Authorization". Returns the matching line.
 * If no secret was configured/sent, auto-matches by client_sid, caller_id, or default line.
 */
async function verifyWebhook(req) {
  let field = req.body?.Authorization ?? req.body?.authorization;
  if (typeof field === 'string' && field.startsWith('Bearer ')) field = field.slice(7);
  const header = req.get('authorization') || '';
  const provided = (header.startsWith('Bearer ') ? header.slice(7) : null)
    ?? req.get('x-tcn-webhook-secret') ?? req.body?.secret ?? field;

  // 1. If a secret is provided, verify against lines with configured secrets
  if (provided) {
    const given = Buffer.from(String(provided));
    const lines = await callingRepository.listLinesWithWebhookSecret();
    const matched = lines.find((line) => {
      const plain = line.webhook_secret_encrypted ? secretBox.decrypt(line.webhook_secret_encrypted) : null;
      if (!plain) return false;
      const expected = Buffer.from(plain);
      return given.length === expected.length && crypto.timingSafeEqual(given, expected);
    });
    if (matched) return matched;
  }

  // 2. If no secret provided or no secret matched, fallback to line by client_sid / caller_id
  const body = req.body || {};
  const clientSid = pick(body, ['client_sid', 'clientSid', 'ClientSid', 'clientId', 'client_id']);
  const callerId = pick(body, ['caller_id', 'callerId', 'from', 'ani', 'callerAni', 'phone_number', 'phoneNumber']);

  const matchedLine = await callingRepository.findMatchingLine({ clientSid, callerId });
  if (matchedLine) return matchedLine;

  return null;
}

/** POST .../tcn/webhook - final call result + recording link. */
async function handleCallResult(req) {
  const line = await verifyWebhook(req);
  if (!line) throw ApiError.unauthorized('Invalid webhook secret.', 'CALLING_WEBHOOK_UNAUTHORIZED');
  const body = req.body || {};
  const tenantId = line.tenant_id;
  const pool = await companyPool(tenantId);

  const callSid = pick(body, ['call_sid', 'Callsid', 'CallSid', 'callSid', 'callsid']);
  const callType = String(pick(body, ['call_type', 'CallType', 'direction']) || '').toLowerCase();
  const inbound = /in/.test(callType) && !/manual/.test(callType);
  const customer = inbound ? pick(body, ['caller_id', 'callerId']) : pick(body, ['phone_number', 'phoneNumber']);
  const talkSeconds = Number(pick(body, ['talk_duration', 'talkDuration', 'duration']) || 0);
  const rawResult = pick(body, ['result_string', 'result', 'Result']);
  const mapped = fromProviderResult(rawResult, talkSeconds, { inbound });
  const recordingUrl = pick(body, ['recording_url', 'recordingUrl']);
  const endedAt = pick(body, ['end_time_of_call', 'endTimeOfCall']);
  const agentSid = body.agent_info?.agentSid ?? body.agentInfo?.agentSid ?? pick(body, ['agentSid', 'agent_sid']);
  const lead = customer ? await callingRepository.findLeadByPhone(pool, customer) : null;

  let call = callSid ? await callingRepository.findCallByProviderSid(pool, callSid) : null;
  if (!call) {
    const byAgent = agentSid ? await callingRepository.findConnectionByAgentSid(tenantId, agentSid, line.line_id) : null;
    const lastCaller = !byAgent && lead ? await callingRepository.findLastCallerForLead(pool, lead.lead_id) : null;
    const userId = byAgent?.user_id || lastCaller?.user_id || lead?.owner_user_id;
    if (!userId) {
      console.error('[calling] Webhook call could not be matched to a user', { callSid, tenantId });
      return { ok: false, reason: 'no_matching_user' };
    }
    call = await callingRepository.insertCall(pool, {
      userId, leadId: lead?.lead_id, phoneNumber: customer, direction: inbound ? 'inbound' : 'outbound',
      provider: 'tcn', providerCallSid: callSid && String(callSid), lineId: line.line_id, status: mapped.status, ended: true,
    });
  }

  let status = mapped.status;
  const appSawAnswer = Boolean(call.answered_at) && !['unknown'].includes(call.call_status);
  if (appSawAnswer && ['missed', 'no_answer'].includes(status)) status = call.call_status;
  if (status === 'answered' && TERMINAL_STATUSES.has(call.call_status)) status = call.call_status;
  if (status === 'answered' && talkSeconds > 0) status = 'completed';
  const changed = status !== call.call_status;
  const reason = changed && mapped.reason ? reasonText(mapped.reason) : null;

  const updated = await callingRepository.applyCallResult(pool, call.call_id, {
    status,
    providerStatus: rawResult ? String(rawResult).slice(0, 80) : null,
    endedAt: endedAt ? new Date(endedAt) : null,
    durationSeconds: Number.isFinite(talkSeconds) && talkSeconds > 0 ? Math.round(talkSeconds) : null,
    recordingUrl,
    leadId: lead?.lead_id,
    lineId: line.line_id,
    outcome: ['missed', 'no_answer', 'busy'].includes(status) ? 'No Answer' : null,
    endReason: reason || (call.call_status === 'unknown'
      ? reasonText(mapped.reason || (status === 'completed' ? 'call_completed' : defaultReason(status, null)))
      : null),
    endedBy: defaultEndedBy(status),
  });
  await callingRepository.addCallEvent(pool, call.call_id, 'provider_result', {
    result: rawResult ? String(rawResult).slice(0, 80) : null,
    status,
    ...(talkSeconds > 0 ? { talkSeconds: Math.round(talkSeconds) } : {}),
  }, 'tcn');
  if (recordingUrl) await callingRepository.queueRecording(tenantId, call.call_id, recordingUrl);

  if (!inbound && !/manual/.test(callType)) {
    const campaignId = await dialerService.recordCallResult(pool, {
      phone: customer,
      leadId: lead?.lead_id || call.lead_id,
      callId: call.call_id,
      callStatus: status,
      reason: mapped.reason ? reasonText(mapped.reason) : null,
      result: rawResult ? String(rawResult) : null,
      taskSid: pick(body, ['campaign_sid', 'campaignSid', 'task_sid', 'taskSid']),
    }).catch((err) => { console.error('[calling] Could not save the auto dialer result', { error: err.message }); return null; });
    if (campaignId) await callingRepository.setCallParty(pool, call.call_id, { campaignId });
  }
  return { ok: true, callId: updated.call_id, status };
}

/** POST .../tcn/route - which agent should a call-back ring? (sticky agent) */
async function routeCallback(req) {
  const line = await verifyWebhook(req);
  if (!line) throw ApiError.unauthorized('Invalid webhook secret.', 'CALLING_WEBHOOK_UNAUTHORIZED');
  const phone = pick(req.body || {}, ['phone', 'phoneNumber', 'ani']);
  const pool = await companyPool(line.tenant_id);
  const lead = phone ? await callingRepository.findLeadByPhone(pool, phone) : null;
  if (!lead) return { found: false, reason: 'lead_not_found' };

  const last = await callingRepository.findLastCallerForLead(pool, lead.lead_id);
  const userId = last?.user_id || lead.owner_user_id;
  if (!userId) return { found: true, lead_id: lead.lead_id, routable: false, reason: 'no_prior_call_and_no_owner' };

  const connection = await callingRepository.findRoutableConnection(line.tenant_id, userId, line.line_id);
  if (!connection) return { found: true, lead_id: lead.lead_id, routable: false, reason: 'agent_not_configured' };
  if (!connection.extension_number) return { found: false };

  const names = await callingRepository.findUserNames(pool, [userId]);
  return {
    found: true,
    routable: true,
    lead_id: lead.lead_id,
    route_to: last ? 'last_agent' : 'lead_owner',
    tcn_extension: connection.extension_number,
    agent: {
      user_id: userId,
      name: names.get(userId)?.user_name || null,
      tcn_agent_id: connection.agent_sid,
      tcn_hunt_group_id: connection.hunt_group_sid,
      last_call_at: last?.started_at || null,
    },
  };
}

async function setMyExtension(tenantId, userId, lineId, extension) {
  const saved = await callingRepository.setAgentExtension(tenantId, userId, lineId, extension);
  if (!saved) throw ApiError.notFound('Connect this phone line first.', 'CALLING_NOT_CONNECTED');
  return { extension: extension || '' };
}

module.exports = {
  customerFromRows,
  firstNumber,
  mapResult,
  registerIncoming,
  acceptIncoming,
  declineIncoming,
  lookupCaller,
  verifyWebhook,
  handleCallResult,
  routeCallback,
  setMyExtension,
};

