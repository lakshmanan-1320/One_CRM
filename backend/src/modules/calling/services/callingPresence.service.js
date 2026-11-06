/**
 * src/modules/calling/services/callingPresence.service.js
 *
 * Softphone WebRTC presence: go online, SIP session registration,
 * status heartbeat, ready/pause toggling, and go offline.
 */

const ApiError = require('../../../common/errors/ApiError');
const callingRepository = require('../calling.repository');
const tcn = require('../tcn.client');
const {
  agentContext,
  sessionContext,
  withTcn,
  huntGroupFrom,
} = require('./callingAuth.service');

/** Starts a TCN voice session and returns the one-time SIP login for the browser. */
async function goOnline(tenantId, userId, lineId) {
  const ctx = await agentContext(tenantId, userId, lineId);
  const { connection, config, line } = ctx;

  const skillsResult = await withTcn(ctx, (cfg, token) =>
    tcn.getAgentSkills(cfg, token, { huntGroupSid: connection.hunt_group_sid, agentSid: connection.agent_sid }));
  let huntGroupSid = connection.hunt_group_sid || huntGroupFrom(null, skillsResult);
  if (!huntGroupSid) {
    const agent = await withTcn(ctx, (cfg, token) => tcn.getCurrentAgent(cfg, token)).catch(() => null);
    huntGroupSid = huntGroupFrom(agent, skillsResult);
  }
  if (!huntGroupSid) {
    throw new ApiError(502, 'CALLING_NO_HUNT_GROUP', 'Your TCN login has no hunt group. Please ask your TCN admin to add you to one.');
  }
  if (connection.connection_id && !connection.hunt_group_sid && huntGroupSid) {
    await callingRepository.setAgentHuntGroup(connection.connection_id, huntGroupSid);
  }

  const session = await withTcn(ctx, (cfg, token) =>
    tcn.createSession(cfg, token, { huntGroupSid, skills: skillsResult?.skills || {} }));
  const voiceSessionSid = session?.voiceSessionSid ?? session?.voice_session_sid;
  const registration = session?.voiceRegistration ?? session?.voice_registration;
  if (!voiceSessionSid || !registration) {
    throw new ApiError(502, 'CALLING_SESSION_FAILED', 'The phone service did not start a session. Please try again.');
  }

  await callingRepository.saveAgentSession({ tenantId, userId, lineId, voiceSessionSid });
  return {
    sessionSid: String(voiceSessionSid),
    line: { lineId: line.line_id, name: line.name, callerId: line.caller_id },
    sip: {
      username: registration.username,
      password: registration.password,
      dialUrl: registration.dialUrl ?? registration.dial_url,
      domain: config.sip_domain,
      server: `wss://${config.sip_domain}`,
    },
  };
}

async function getAgentStatus(tenantId, userId, { sessionSid, keepAlive }, pool = null) {
  const ctx = await sessionContext(tenantId, userId);
  const sid = sessionSid || ctx.session.voice_session_sid;
  const raw = await withTcn(ctx, (cfg, token) => tcn.getAgentStatus(cfg, token, { sessionSid: sid, keepAlive }));
  // The heartbeat also keeps this user's open calls from being closed as abandoned.
  if (keepAlive && pool) await callingRepository.touchOpenCalls(pool, userId).catch(() => {});
  const current = String(raw?.currentSessionId ?? '');
  const sipCode = Number(raw?.lastSipCode);
  return {
    statusDesc: String(raw?.statusDesc || '').toUpperCase(),
    currentSessionId: current && current !== '0' ? current : null,
    keepAliveSucceeded: raw?.keepAliveSucceeded === true,
    paused: raw?.paused === true,
    // Phone network code of the last call (e.g. 486 = busy); 0 when none.
    lastSipCode: Number.isFinite(sipCode) ? sipCode : 0,
    // TCN lost the other side of the call.
    lostCall: raw?.agentPeerIsLostCall === true,
  };
}

async function setReady(tenantId, userId, { sessionSid }) {
  const ctx = await sessionContext(tenantId, userId);
  try {
    await withTcn(ctx, (cfg, token) => tcn.setReady(cfg, token, { sessionSid: sessionSid || ctx.session.voice_session_sid }));
  } catch (err) {
    const msg = String(err?.message || '');
    const code = err?.code;
    if (
      code === 'CALLING_INVALID_STATE' ||
      msg.includes('does not handle event') ||
      msg.includes('not available in the current call state') ||
      msg.includes('already')
    ) {
      console.warn('[calling.setReady] Agent already ready / non-fatal event:', code, msg);
      return { ok: true };
    }
    throw err;
  }
  return { ok: true };
}

/** Pause taking calls or resume (READY). */
async function setAvailability(tenantId, userId, { available }) {
  const ctx = await sessionContext(tenantId, userId);
  const sessionSid = ctx.session?.voice_session_sid;
  if (sessionSid) {
    try {
      if (available) {
        await withTcn(ctx, (cfg, token) => tcn.setReady(cfg, token, { sessionSid }));
      } else {
        await withTcn(ctx, (cfg, token) => tcn.pauseAgent(cfg, token, { sessionSid }));
      }
    } catch (err) {
      const msg = String(err?.message || '');
      const code = err?.code;
      if (
        code === 'CALLING_INVALID_STATE' ||
        msg.includes('does not handle event') ||
        msg.includes('not available in the current call state') ||
        msg.includes('not found in event cache') ||
        msg.includes('already') ||
        msg.includes('no session sid')
      ) {
        console.warn('[calling.setAvailability] Non-fatal TCN availability response:', code, msg);
        return { available };
      }
      throw err;
    }
  }
  return { available };
}

async function goOffline(tenantId, userId) {
  await callingRepository.removeAgentSession(tenantId, userId);
  return { online: false };
}

module.exports = {
  goOnline,
  getAgentStatus,
  setReady,
  setAvailability,
  goOffline,
};

