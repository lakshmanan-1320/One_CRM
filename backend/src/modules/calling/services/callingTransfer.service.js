/**
 * src/modules/calling/services/callingTransfer.service.js
 *
 * Warm transfer, 3-way conference, participant muting,
 * conference completion, and cancelation.
 */

const ApiError = require('../../../common/errors/ApiError');
const callingRepository = require('../calling.repository');
const tcn = require('../tcn.client');
const { toE164, toLocalNumber, toApiError } = require('./callingCommon');
const { sessionContext, withTcn } = require('./callingAuth.service');
const callingNotification = require('./callingNotification.service');

/** Colleagues who have connected a phone line (TCN has no "list agents" API). */
async function listTransferTargets(tenantId, pool, userId) {
  const connections = (await callingRepository.listAgentConnections(tenantId)).filter((c) => c.user_id !== userId && !c.last_error);
  const sessions = await callingRepository.listActiveAgentSessions(tenantId).catch(() => []);
  const onlineUserIds = new Set(sessions.map((s) => s.user_id));
  const unique = [...new Map(connections.map((c) => [c.user_id, c])).values()];
  const names = await callingRepository.findUserNames(pool, unique.map((c) => c.user_id));
  return unique.map((c) => ({
    userId: c.user_id,
    name: names.get(c.user_id)?.user_name || 'Team member',
    online: onlineUserIds.has(c.user_id),
    hasLine: Boolean(c.agent_sid && c.refresh_token_encrypted),
  }));
}

/** Live session id from TCN (in-call actions must use it). */
async function liveSessionSid(ctx, sessionSid) {
  const raw = await withTcn(ctx, (cfg, token) => tcn.getAgentStatus(cfg, token, { sessionSid, keepAlive: false })).catch(() => null);
  const current = String(raw?.currentSessionId ?? '');
  return current && current !== '0' ? current : String(sessionSid);
}

function toTransferView(row) {
  return row && { transferId: row.transfer_id, type: row.target_type, label: row.target_label, sessionSid: row.session_sid, conferenced: Boolean(row.conferenced_at) };
}

async function startCallTransfer(tenantId, pool, userId, { type, targetUserId, phone, sessionSid, callId }) {
  const ctx = await sessionContext(tenantId, userId);
  const sid = await liveSessionSid(ctx, sessionSid);
  const open = await callingRepository.findOpenTransfer(pool, userId);
  if (open && open.session_sid === sid) {
    throw new ApiError(409, 'CALLING_TRANSFER_OPEN', `A transfer to ${open.target_label} is already in progress.`, { transfer: toTransferView(open) });
  }

  let body;
  let label;
  let detail;
  if (type === 'agent') {
    if (targetUserId === userId) throw ApiError.badRequest("You can't transfer a call to yourself.", 'CALLING_TRANSFER_SELF');
    // destinationAgentId must be the colleague's agentSid under the same TCN account: same line first.
    const target = await callingRepository.findRoutableConnection(tenantId, targetUserId, ctx.line.line_id);
    if (!target?.agent_sid) throw ApiError.badRequest('This colleague has not connected a phone line.', 'CALLING_TRANSFER_UNAVAILABLE');
    const names = await callingRepository.findUserNames(pool, [targetUserId]);
    label = names.get(targetUserId)?.user_name || 'Colleague';
    detail = String(target.agent_sid);

    const targetSession = await callingRepository.findAgentSession(tenantId, targetUserId);
    if (!targetSession?.voice_session_sid) {
      throw ApiError.badRequest(
        `${label} is currently offline. Your colleague must be logged into their softphone to receive a transfer. Switch to "Phone Number" to call their mobile instead.`,
        'CALLING_TARGET_OFFLINE'
      );
    }

    body = { sessionSid: sid, destinationAgentId: String(target.agent_sid) };
  } else {
    const destination = toE164(phone, ctx.config.default_country_code);
    // TCN requires local registered Caller ID (10 digits) without +91 prefix
    const localCallerId = toLocalNumber(ctx.line.caller_id) || String(ctx.line.caller_id || '').replace(/^\+91/, '').replace(/\D/g, '');
    if (!destination) throw ApiError.badRequest('Please enter a valid phone number.', 'CALLING_INVALID_NUMBER');
    label = destination;
    detail = destination;
    body = {
      sessionSid: sid,
      session_sid: sid,
      callerId: localCallerId,
      caller_id: localCallerId,
      destination,
      callerHold: true,
      caller_hold: true,
      reserved_carriers: [],
      reservedCarriers: [],
    };
  }

  // 1. Explicitly place the active caller on hold in TCN PBX switch so audio is cut and hold music plays:
  await withTcn(ctx, (cfg, token) => tcn.holdCall(cfg, token, { sessionSid: sid, holdType: 'SIMPLE' })).catch(() => {});
  if (callId) {
    await callingRepository.markHoldStarted(pool, callId).catch(() => {});
    await callingRepository.addCallEvent(pool, callId, 'on_hold').catch(() => {});
  }

  const record = {
    callId,
    userId,
    targetType: type,
    targetLabel: label,
    targetDetail: detail,
    targetUserId: type === 'agent' ? targetUserId : null,
    sessionSid: sid,
  };
  try {
    await withTcn(ctx, (cfg, token) => tcn.startTransfer(cfg, token, type, body));
  } catch (err) {
    // If transfer start fails, unhold caller so they are not left stuck on hold
    await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid: sid })).catch(() => {});
    await callingRepository.insertTransfer(pool, { ...record, status: 'failed', error: String(err.message).slice(0, 250) });
    throw err;
  }
  const inserted = await callingRepository.insertTransfer(pool, record);
  if (callId) {
    await callingRepository.addCallEvent(pool, callId, 'transfer_started', {
      type,
      targetLabel: label,
      targetDetail: detail,
    });
  }

  if (type === 'agent' && targetUserId) {
    callingNotification.notifyCallTransferred(tenantId, pool, {
      transfer: { ...inserted, targetUserId, target_label: label },
      callerUserId: userId,
      type: 'initiated',
    }).catch((err) => console.warn('[Calling] notifyCallTransferred warning:', err.message));
  }

  return toTransferView(inserted);
}

async function getOpenTransfer(pool, userId) {
  return toTransferView(await callingRepository.findOpenTransfer(pool, userId));
}

async function requireOpenTransfer(pool, userId) {
  const open = await callingRepository.findOpenTransfer(pool, userId);
  if (!open) throw ApiError.conflict('There is no transfer in progress.', 'CALLING_NO_TRANSFER');
  return open;
}

/** Members currently on the transfer (the held caller, the colleague / number). */
async function listTransferMembers(tenantId, poolOrUserId, userIdOrOptions, maybeOptions) {
  const hasPool = poolOrUserId && typeof poolOrUserId.query === 'function';
  const pool = hasPool ? poolOrUserId : null;
  const userId = hasPool ? userIdOrOptions : poolOrUserId;
  const options = (hasPool ? maybeOptions : userIdOrOptions) || {};
  const sessionSid = options.sessionSid;

  const ctx = await sessionContext(tenantId, userId);
  const raw = await withTcn(ctx, (cfg, token) => tcn.getAgentStatus(cfg, token, { sessionSid, keepAlive: false }));

  let openTransfer = null;
  let callDetail = null;
  if (pool) {
    try {
      openTransfer = await callingRepository.findOpenTransfer(pool, userId);
      if (openTransfer?.call_id) {
        callDetail = await callingRepository.findCallDetail(pool, openTransfer.call_id);
      }
    } catch (_) {}
  }

  const rawMembers = raw?.transferMembers || [];

  // Identify the Host Agent index:
  let agentIndex = rawMembers.findIndex((m) => {
    const rawType = String(m.memberType || '').toUpperCase();
    const rawLabel = String(m.displayLabel || '');
    const isTargetAgent = openTransfer?.target_type === 'agent' && (
      (openTransfer.target_detail && rawLabel.includes(String(openTransfer.target_detail))) ||
      (openTransfer.target_label && rawLabel.toLowerCase().includes(openTransfer.target_label.toLowerCase()))
    );
    return !isTargetAgent && (rawType === 'AGENT' || /AGENT/i.test(rawLabel));
  });

  // If there are 3 members and no agent was matched by type, slot 3 (index 2) is the agent:
  if (agentIndex === -1 && rawMembers.length >= 3) {
    agentIndex = 2;
  }

  // Non-agent candidate indices for Customer and Target:
  const candidateIndices = rawMembers.map((_, i) => i).filter((i) => i !== agentIndex);

  let customerIndex = -1;
  const custSid = callDetail?.provider_call_sid ? String(callDetail.provider_call_sid) : null;
  const custPhone = callDetail?.phone_number ? String(callDetail.phone_number) : null;
  const targetLabel = openTransfer?.target_label ? String(openTransfer.target_label) : null;

  // 1. Try matching customer call SID in displayLabel:
  if (custSid) {
    customerIndex = candidateIndices.find((i) => String(rawMembers[i].displayLabel || '').includes(custSid));
  }

  // 2. Try matching customer phone:
  if ((customerIndex === -1 || customerIndex === undefined) && custPhone) {
    customerIndex = candidateIndices.find((i) => {
      const m = rawMembers[i];
      return (m.phoneNumber && String(m.phoneNumber).includes(custPhone)) ||
             String(m.displayLabel || '').includes(custPhone);
    });
  }

  // 3. Try matching target label / phone (if target matches, the OTHER candidate is customer):
  if ((customerIndex === -1 || customerIndex === undefined) && targetLabel) {
    const targetIdx = candidateIndices.find((i) => {
      const m = rawMembers[i];
      return (m.phoneNumber && String(m.phoneNumber).includes(targetLabel)) ||
             String(m.displayLabel || '').includes(targetLabel);
    });
    if (targetIdx !== -1 && targetIdx !== undefined) {
      customerIndex = candidateIndices.find((i) => i !== targetIdx);
    }
  }

  // 4. Fallback: first candidate is customer:
  if (customerIndex === -1 || customerIndex === undefined) {
    customerIndex = candidateIndices.length > 0 ? candidateIndices[0] : 0;
  }

  return rawMembers.map((m, index) => {
    const isMuted = Boolean(m.isMuted);
    let role = 'participant';
    let isAgent = false;
    let label = '';
    let phone = m.phoneNumber || null;

    if (index === agentIndex) {
      role = 'agent';
      isAgent = true;
      label = 'You (Agent)';
    } else if (index === customerIndex) {
      role = 'caller';
      const name = callDetail?.lead_name || 'Customer';
      phone = callDetail?.phone_number || m.phoneNumber || null;
      label = phone ? `${name} (${phone})` : name;
    } else {
      role = 'target';
      if (openTransfer?.target_type === 'agent') {
        label = openTransfer?.target_label || 'Colleague';
      } else {
        phone = openTransfer?.target_label || m.phoneNumber || null;
        label = openTransfer?.target_label || 'Consulted Number';
      }
    }

    return {
      id: m.identifier,
      label,
      rawLabel: m.displayLabel,
      phone,
      isAgent,
      muted: isMuted,
      role,
    };
  });
}

async function completeTransfer(tenantId, pool, userId) {
  const open = await requireOpenTransfer(pool, userId);
  const ctx = await sessionContext(tenantId, userId);
  const body = { sessionSid: open.session_sid, session_sid: open.session_sid };
  if (open.target_type === 'number') {
    const members = await listTransferMembers(tenantId, pool, userId, { sessionSid: open.session_sid });
    body.memberIdentifiers = members.map((m) => m.id);
    body.member_identifiers = body.memberIdentifiers;
  }
  await withTcn(ctx, (cfg, token) => tcn.approveTransfer(cfg, token, open.target_type, body));
  await callingRepository.closeTransfer(pool, open.transfer_id, { status: 'completed' });
  if (open.call_id) {
    const isConferenced = Boolean(open.conferenced_at);
    const endReason = isConferenced
      ? `3-Way Conference handed off to ${open.target_label}`
      : `Transferred to ${open.target_label}`;
    await callingRepository.updateCall(pool, open.call_id, { endReason });
    await callingRepository.addCallEvent(pool, open.call_id, isConferenced ? 'conference_completed' : 'transfer_completed', {
      type: open.target_type,
      targetLabel: open.target_label,
    });
  }

  if (open.target_type === 'agent') {
    callingNotification.notifyCallTransferred(tenantId, pool, {
      transfer: open,
      callerUserId: userId,
    }).catch((err) => console.warn('[Calling] notifyCallTransferred warning:', err.message));
  }

  return { completed: true };
}

async function cancelCallTransfer(tenantId, pool, userId) {
  const open = await requireOpenTransfer(pool, userId);
  const ctx = await sessionContext(tenantId, userId);
  let callDetail = null;
  if (open.call_id) {
    try { callDetail = await callingRepository.findCallDetail(pool, open.call_id); } catch (_) {}
  }

  try {
    await withTcn(ctx, (cfg, token) => tcn.cancelTransfer(cfg, token, open.target_type, {
      sessionSid: open.session_sid,
      session_sid: open.session_sid,
    }));
  } catch (err) {
    // When TCN is in PEERED or CONFERENCED state, cancelTransfer endpoint is rejected because the target answered.
    // In PEERED state, we disconnect the transfer consultation leg and take the original caller off hold.
    if (/PEERED|CONFERENCE|does not handle event/i.test(err?.message || '')) {
      try {
        const raw = await withTcn(ctx, (cfg, token) => tcn.getAgentStatus(cfg, token, { sessionSid: open.session_sid, keepAlive: false })).catch(() => null);
        const members = raw?.transferMembers || [];
        const customerSid = callDetail?.provider_call_sid;
        const targetMember = members.find((m, idx) => {
          if (customerSid && String(m.displayLabel || '').includes(String(customerSid))) return false;
          return idx > 0 || members.length === 1;
        }) || members[1];

        const match = (targetMember?.displayLabel || '').match(/\d+/);
        if (match) {
          await withTcn(ctx, (cfg, token) => tcn.disconnectCall(cfg, token, { sessionSid: open.session_sid, callSid: match[0] })).catch(() => {});
        }
      } catch (_) {}
    } else {
      console.warn('[Calling] cancelTransfer non-peered error:', err.message);
    }
  }

  // Always resume the held caller so the agent and customer can speak again:
  await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid: open.session_sid })).catch(() => {});

  await callingRepository.closeTransfer(pool, open.transfer_id, { status: 'cancelled' });
  if (open.call_id) {
    await callingRepository.addCallEvent(pool, open.call_id, 'transfer_cancelled', {
      type: open.target_type,
      targetLabel: open.target_label,
    });
  }
  return { cancelled: true };
}

async function setTransferMemberMuted(tenantId, userId, { sessionSid, memberId, mute }) {
  const ctx = await sessionContext(tenantId, userId);
  try {
    await withTcn(ctx, (cfg, token) => tcn.setTransferMemberMuted(cfg, token, { sessionSid, memberIdentifier: memberId, mute }));
  } catch (err) {
    if (/unable to unhold caller/i.test(err?.message || '')) {
      return { muted: false, warning: 'Participant is already active in the conference.' };
    }
    if (/PEERED|does not handle event/i.test(err?.message || '')) {
      throw new ApiError(400, 'CALLING_INVALID_STATE', 'Only the customer can be placed on hold during a 3-way conference. To dismiss the consulted number, click "End Conference & Keep Caller".');
    }
    throw toApiError(err);
  }
  return { muted: mute };
}

/** Brings everyone together: unmute the held caller, otherwise take the call off hold. */
async function startConference(tenantId, pool, userId) {
  const open = await requireOpenTransfer(pool, userId);
  const ctx = await sessionContext(tenantId, userId);
  const members = await listTransferMembers(tenantId, pool, userId, { sessionSid: open.session_sid });
  const held = members.filter((m) => m.muted && !m.isAgent);
  if (held.length) {
    for (const member of held) {
      await withTcn(ctx, (cfg, token) => tcn.setTransferMemberMuted(cfg, token, { sessionSid: open.session_sid, memberIdentifier: member.id, mute: false })).catch(async (err) => {
        if (/PEERED|does not handle event|unable to unhold caller/i.test(err?.message || '')) {
          await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid: open.session_sid })).catch(() => {});
        } else {
          throw err;
        }
      });
    }
    // Also explicitly resume call on PBX switch to ensure audio bridge unholds all parties:
    await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid: open.session_sid })).catch(() => {});
  } else {
    await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid: open.session_sid }));
  }
  await callingRepository.closeTransfer(pool, open.transfer_id, { conferenced: true });
  if (open.call_id) {
    await callingRepository.updateCall(pool, open.call_id, {
      endReason: `3-Way Conference with ${open.target_label}`,
    });
    await callingRepository.addCallEvent(pool, open.call_id, 'conference_started', {
      type: open.target_type,
      targetLabel: open.target_label,
    });
  }

  if (open.target_type === 'agent') {
    callingNotification.notifyConferenceJoined(tenantId, pool, {
      transfer: open,
      callerUserId: userId,
    }).catch((err) => console.warn('[Calling] notifyConferenceJoined warning:', err.message));
  }

  return { conferenced: true };
}

/** The call ended with a transfer still open. */
async function forgetTransfer(pool, userId) {
  const open = await callingRepository.findOpenTransfer(pool, userId);
  if (open) {
    await callingRepository.closeTransfer(pool, open.transfer_id, { status: 'ended' });
    if (open.call_id && open.conferenced_at) {
      await callingRepository.updateCall(pool, open.call_id, {
        endReason: `3-Way Conference with ${open.target_label}`,
      });
    }
  }
  return { ok: true };
}

module.exports = {
  listTransferTargets,
  liveSessionSid,
  toTransferView,
  startCallTransfer,
  getOpenTransfer,
  requireOpenTransfer,
  listTransferMembers,
  completeTransfer,
  cancelCallTransfer,
  setTransferMemberMuted,
  startConference,
  forgetTransfer,
};

