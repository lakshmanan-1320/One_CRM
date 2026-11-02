/**
 * frontend/src/features/calling/store/useSoftphoneStore.js
 *
 * Zustand store for the live softphone (TCN). Holds what the UI shows; the
 * SIP.js objects and timers live in module scope (not serialisable).
 *
 * How TCN works (integration guide + Cleartouch Operator API):
 *   - "Go online" starts a TCN voice session; the browser joins it with ONE
 *     SIP INVITE. Every call's audio (out, in, auto dialer) arrives on it.
 *   - Agent state is only known by polling agentgetstatus: keep-alive every
 *     30 s, every 2 s during a call, every 3 s while idle (to spot incoming
 *     PBX calls and auto dialer connects).
 *   - Incoming calls ring either as a SIP INVITE or as PBX_POPUP_LOCKED.
 *   - After each call TCN puts the agent in WRAPUP; we set them Ready again.
 *
 * Phases: offline -> connecting -> ready <-> paused
 *         ready -> dialing -> on_call -> wrap_up -> ready
 *         ready -> ringing_in -> on_call | ready (declined / missed)
 */

import { create } from 'zustand';
import { UserAgent, Inviter, SessionState } from 'sip.js';
import { callingService } from '../services/callingService';
import { useCallingStore } from './useCallingStore';

const KEEPALIVE_MS = 30000;
const CALL_POLL_MS = 2000;
const IDLE_POLL_MS = 3000;
const WRAPUP_POLL_MS = 5000;
const WRAPUP_LIMIT_MS = 2 * 60 * 1000;
const SIP_RING_LIMIT_MS = 15000;
const PBX_RING_LIMIT_MS = 2 * 60 * 1000;
const SIP_TIMEOUT_MS = 20000;
const ON_CALL_STATES = new Set(['INCALL', 'TALKING', 'PEERED']);
const IDLE_STATES = new Set(['READY', 'AVAILABLE']);
const DEAD_STATES = new Set(['DISCONNECTED', 'LOGGED_OUT']);
const PAUSED_STATES = new Set(['UNAVAILABLE', 'UNAVALIABLE']); // TCN really sends the misspelt form
const RING_STATE = 'PBX_POPUP_LOCKED';
const IGNORED_CALLER = /^(incoming|unknown|anonymous|private|restricted)$/i;
const STUN_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

const errorMessage = (err, fallback) =>
  err?.response?.data?.error?.message || err?.response?.data?.message || err?.message || fallback;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── Module-scope engine (SIP.js objects, timers) ─────────────────────────────

const engine = {
  ua: null,
  presence: null,
  invitation: null,
  audio: null,
  timers: { keepAlive: null, callPoll: null, idlePoll: null, wrapUp: null, ring: null },
  keepAliveFailures: 0,
  onCallStreak: 0,
  callStartedAt: 0,
  wrapUpStartedAt: 0,
  readyRequested: false,
};

function clearTimer(name) {
  if (engine.timers[name]) {
    clearInterval(engine.timers[name]);
    clearTimeout(engine.timers[name]);
  }
  engine.timers[name] = null;
}

function remoteAudioElement() {
  if (!engine.audio) {
    engine.audio = document.createElement('audio');
    engine.audio.autoplay = true;
    engine.audio.id = 'calling-remote-audio';
    document.body.appendChild(engine.audio);
  }
  return engine.audio;
}

/** All call audio arrives on the presence session; play it. */
function attachRemoteAudio(session) {
  const pc = session.sessionDescriptionHandler?.peerConnection;
  if (!pc) return;
  const stream = new MediaStream();
  pc.getReceivers().forEach((receiver) => receiver.track && stream.addTrack(receiver.track));
  const el = remoteAudioElement();
  el.srcObject = stream;
  el.play().catch(() => {});
}

function setMicEnabled(enabled) {
  const pc = engine.presence?.sessionDescriptionHandler?.peerConnection;
  pc?.getSenders().forEach((sender) => { if (sender.track) sender.track.enabled = enabled; });
}

/** Caller number from a SIP INVITE, ignoring labels like "incoming" or "anonymous". */
function callerFromInvitation(invitation) {
  const fromUri = invitation.remoteIdentity?.uri?.user;
  const header = invitation.request?.getHeader?.('P-Asserted-Identity') || invitation.request?.getHeader?.('Remote-Party-ID') || '';
  const fromHeader = header.match(/sip:\+?(\d{6,15})@/)?.[1];
  const candidate = [fromUri, fromHeader].find((v) => v && !IGNORED_CALLER.test(v) && /\d{6,}/.test(v));
  return candidate ? String(candidate).replace(/[^\d+]/g, '') : null;
}

async function stopSip() {
  try {
    if (engine.invitation) await engine.invitation.reject().catch(() => {});
    if (engine.presence) {
      if (engine.presence.state === SessionState.Established) await engine.presence.bye();
      else if (engine.presence.state === SessionState.Establishing) await engine.presence.cancel();
    }
  } catch (_) { /* already gone */ }
  try { if (engine.ua) await engine.ua.stop(); } catch (_) { /* already stopped */ }
  engine.presence = null;
  engine.invitation = null;
  engine.ua = null;
  if (engine.audio) engine.audio.srcObject = null;
}

/** Joins the TCN voice session with one SIP INVITE (not REGISTER). */
function startSip({ username, password, dialUrl, domain, server }, { onDropped, onInvite }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) { settled = true; reject(new Error('The phone connection timed out. Please try again.')); }
    }, SIP_TIMEOUT_MS);

    engine.ua = new UserAgent({
      uri: UserAgent.makeURI(`sip:${username}@${domain}`),
      transportOptions: { server, keepAliveInterval: 20 },
      authorizationUsername: username,
      authorizationPassword: password,
      logLevel: 'error',
      sessionDescriptionHandlerFactoryOptions: {
        constraints: { audio: true, video: false },
        peerConnectionConfiguration: { iceServers: STUN_SERVERS },
      },
      delegate: { onInvite },
    });

    engine.ua.start().then(() => {
      const inviter = new Inviter(engine.ua, UserAgent.makeURI(`sip:${dialUrl}@${domain}`));
      engine.presence = inviter;
      inviter.stateChange.addListener((state) => {
        if (state === SessionState.Established) {
          attachRemoteAudio(inviter);
          if (!settled) { settled = true; clearTimeout(timeout); resolve(); }
        } else if (state === SessionState.Terminated) {
          if (!settled) {
            settled = true; clearTimeout(timeout);
            reject(new Error('The phone service closed the connection. Please try again.'));
          } else {
            onDropped();
          }
        }
      });
      inviter.invite().catch((err) => {
        if (!settled) { settled = true; clearTimeout(timeout); reject(err); }
      });
    }).catch((err) => {
      if (!settled) { settled = true; clearTimeout(timeout); reject(err); }
    });
  });
}

// ── Store ────────────────────────────────────────────────────────────────────

const initialState = {
  phase: 'offline',
  line: null,
  sessionSid: null,
  currentSessionId: null,
  call: null,
  incoming: null,
  transfer: null,
  transferTargets: [],
  lastCall: null,
  muted: false,
  busy: null,
  error: null,
};

export const useSoftphoneStore = create((set, get) => {
  /** Session id for in-call actions: always prefer TCN's live currentSessionId. */
  const liveSid = () => get().currentSessionId || get().sessionSid;
  const refreshCallingStatus = () => useCallingStore.getState().fetchStatus({ force: true }).catch(() => {});

  function stopAllTimers() {
    Object.keys(engine.timers).forEach(clearTimer);
  }

  async function failConnection(message) {
    stopAllTimers();
    await stopSip();
    callingService.goOffline().catch(() => {});
    set({ ...initialState, panelOpen: get().panelOpen, dialNumber: get().dialNumber, phase: 'error', error: message });
  }

  /** Presence SIP dropped. Never reconnect mid-call: that would cut the audio. */
  function onPresenceDropped() {
    if (get().call) {
      set({ error: 'The phone connection dropped. Finish this call, then go online again.' });
      return;
    }
    failConnection('Your phone connection dropped. Select "Go online" to reconnect.');
  }

  async function keepAliveTick() {
    try {
      const status = await callingService.getAgentStatus(liveSid(), true);
      if (status.currentSessionId) set({ currentSessionId: status.currentSessionId });
      const { phase, call } = get();
      const dead = DEAD_STATES.has(status.statusDesc)
        || (!call && phase === 'ready' && PAUSED_STATES.has(status.statusDesc));
      engine.keepAliveFailures = dead ? engine.keepAliveFailures + 1 : 0;
      if (status.statusDesc === RING_STATE && phase === 'ready') handleIncoming('pbx', null);
      // WRAPUP while no call is active means the agent is stuck - set Ready again.
      if (status.statusDesc === 'WRAPUP' && !call && phase === 'ready') callingService.setReady(liveSid()).catch(() => {});
    } catch (_) {
      engine.keepAliveFailures += 1;
    }
    if (engine.keepAliveFailures >= 3) failConnection('Lost contact with the phone service. Select "Go online" to reconnect.');
  }

  function startKeepAlive() {
    clearTimer('keepAlive');
    engine.keepAliveFailures = 0;
    engine.timers.keepAlive = setInterval(keepAliveTick, KEEPALIVE_MS);
  }

  /** While idle: spot PBX rings and auto dialer connects (no SIP INVITE for those). */
  function startIdlePoll() {
    clearTimer('idlePoll');
    engine.timers.idlePoll = setInterval(async () => {
      if (get().phase !== 'ready' || get().call || get().incoming) return;
      try {
        const status = await callingService.getAgentStatus(liveSid(), false);
        if (status.currentSessionId) set({ currentSessionId: status.currentSessionId });
        if (get().phase !== 'ready') return;
        if (status.statusDesc === RING_STATE) handleIncoming('pbx', null);
        else if (ON_CALL_STATES.has(status.statusDesc)) handleDialerConnect();
      } catch (_) { /* next tick */ }
    }, IDLE_POLL_MS);
  }

  /** After a call TCN leaves the agent in WRAPUP; set Ready once, then wait for READY. */
  function startWrapUpMonitor() {
    clearTimer('wrapUp');
    engine.wrapUpStartedAt = Date.now();
    engine.readyRequested = false;
    engine.timers.wrapUp = setInterval(async () => {
      if (Date.now() - engine.wrapUpStartedAt > WRAPUP_LIMIT_MS) {
        clearTimer('wrapUp');
        if (get().phase === 'wrap_up') set({ phase: 'ready' });
        return;
      }
      try {
        const status = await callingService.getAgentStatus(liveSid(), true);
        if (status.currentSessionId) set({ currentSessionId: status.currentSessionId });
        if (status.statusDesc === 'WRAPUP' && !engine.readyRequested) {
          engine.readyRequested = true;
          await sleep(3000);
          await callingService.setReady(liveSid()).catch(() => {});
        } else if (IDLE_STATES.has(status.statusDesc)) {
          clearTimer('wrapUp');
          if (get().phase === 'wrap_up') set({ phase: 'ready' });
        }
      } catch (_) { /* next tick */ }
    }, WRAPUP_POLL_MS);
  }

  /** Records the result, closes the call in the UI and starts wrap-up. */
  async function finishCall(status) {
    clearTimer('callPoll');
    const { call, transfer } = get();
    if (!call) return;
    set({
      call: null, transfer: null, muted: false, phase: 'wrap_up',
      lastCall: call.callId ? { callId: call.callId, leadName: call.leadName || call.phone } : null,
    });
    setMicEnabled(true);
    if (transfer) callingService.forgetTransfer().catch(() => {});
    if (call.callId) callingService.updateCallResult(call.callId, { status }).catch(() => {});
    startWrapUpMonitor();
    refreshCallingStatus();
  }

  /** Every 2 s during a call: detect answered (outbound) and the other side hanging up. */
  function startCallPoll() {
    clearTimer('callPoll');
    engine.onCallStreak = 0;
    engine.callStartedAt = Date.now();
    engine.timers.callPoll = setInterval(async () => {
      const { call } = get();
      if (!call) { clearTimer('callPoll'); return; }
      try {
        const status = await callingService.getAgentStatus(call.sessionSid, false);
        if (status.currentSessionId) set({ currentSessionId: status.currentSessionId });
        const state = status.statusDesc;
        if (ON_CALL_STATES.has(state)) {
          // TCN briefly reports INCALL while an outbound call is still ringing: wait for 2 polls in a row.
          engine.onCallStreak += 1;
          if (engine.onCallStreak >= 2 && !call.answeredAt) {
            set({ call: { ...call, answeredAt: Date.now() } });
            callingService.updateCallResult(call.callId, { status: 'answered' }).catch(() => {});
          }
        } else {
          engine.onCallStreak = 0;
          if (state === 'WRAPUP') finishCall(call.answeredAt ? 'completed' : 'no_answer');
          else if (IDLE_STATES.has(state) && (call.answeredAt || Date.now() - engine.callStartedAt > 10000)) {
            finishCall(call.answeredAt ? 'completed' : 'no_answer');
          }
        }
      } catch (_) { /* keep polling */ }
    }, CALL_POLL_MS);
  }

  /** Fills in the caller once TCN says who it is. */
  async function identifyCaller(callId) {
    try {
      const caller = await callingService.lookupCaller(liveSid(), callId);
      const patch = (item) => (item && item.callId === callId
        ? { ...item, phone: caller.phone || item.phone, leadName: caller.name || item.leadName, leadId: caller.leadId || item.leadId }
        : item);
      set({ incoming: patch(get().incoming), call: patch(get().call) });
    } catch (_) { /* number stays unknown */ }
  }

  /** An incoming ring (SIP INVITE or PBX popup). */
  async function handleIncoming(source, phone) {
    if (get().phase !== 'ready' || get().incoming || get().call) return;
    set({ phase: 'ringing_in', panelOpen: true, incoming: { source, phone, leadName: null, callId: null, startedAt: Date.now() } });
    try {
      const call = await callingService.registerIncoming({ source, ...(phone ? { phone } : {}) });
      if (!get().incoming) return;
      set({ incoming: { ...get().incoming, callId: call.call_id } });
      identifyCaller(call.call_id);
    } catch (_) { /* the ring still shows; it just isn't logged */ }

    clearTimer('ring');
    if (source === 'sip') {
      engine.timers.ring = setTimeout(() => missIncoming(), SIP_RING_LIMIT_MS);
    } else {
      // PBX mode: no SIP INVITE. Poll until answered, or the caller hangs up.
      engine.timers.ring = setInterval(async () => {
        const { incoming } = get();
        if (!incoming) { clearTimer('ring'); return; }
        if (Date.now() - incoming.startedAt > PBX_RING_LIMIT_MS) { missIncoming(); return; }
        try {
          const status = await callingService.getAgentStatus(liveSid(), false);
          if ((IDLE_STATES.has(status.statusDesc) || status.statusDesc === 'WRAPUP') && get().incoming) missIncoming();
        } catch (_) { /* next tick */ }
      }, CALL_POLL_MS);
    }
  }

  async function missIncoming() {
    clearTimer('ring');
    const { incoming } = get();
    if (!incoming) return;
    if (engine.invitation) { engine.invitation.reject().catch(() => {}); engine.invitation = null; }
    set({ incoming: null, phase: 'ready' });
    callingService.declineIncoming(liveSid(), incoming.callId || undefined, true).catch(() => {});
    refreshCallingStatus();
  }

  /** Auto dialer: TCN dialled the lead and connected an answered call to us. */
  async function handleDialerConnect() {
    if (get().call || get().incoming) return;
    set({ phase: 'on_call', panelOpen: true, call: {
      callId: null, callSid: null, sessionSid: liveSid(), leadId: null, leadName: 'Auto dialer call', phone: null,
      direction: 'inbound', startedAt: Date.now(), answeredAt: Date.now(), onHold: false,
    } });
    startCallPoll();
    try {
      const log = await callingService.registerIncoming({ source: 'dialer' });
      if (get().call) set({ call: { ...get().call, callId: log.call_id } });
      identifyCaller(log.call_id);
    } catch (_) { /* call continues unlogged */ }
  }

  function onInvite(invitation) {
    if (get().call || get().incoming || get().phase !== 'ready') {
      invitation.reject().catch(() => {});
      return;
    }
    engine.invitation = invitation;
    invitation.stateChange.addListener((state) => {
      // Caller hung up before we accepted.
      if (state === SessionState.Terminated && get().incoming && engine.invitation === invitation) missIncoming();
    });
    handleIncoming('sip', callerFromInvitation(invitation));
  }

  return {
    ...initialState,
    panelOpen: false,
    dialNumber: '',

    // ── Panel & dial pad ──────────────────────────────────────────────────────
    openPanel: (number) => set({ panelOpen: true, ...(number ? { dialNumber: String(number) } : {}) }),
    closePanel: () => set({ panelOpen: false }),
    togglePanel: () => set({ panelOpen: !get().panelOpen }),
    setDialNumber: (value) => set({ dialNumber: String(value).replace(/[^\d+*#]/g, '').slice(0, 20) }),
    /** On a call the keys play tones; otherwise they type the number. */
    pressKey: async (digit) => {
      const { call } = get();
      if (call && get().phase === 'on_call') {
        try {
          await callingService.keypad(call.sessionSid, digit);
          return { success: true };
        } catch (err) {
          return { success: false, error: errorMessage(err, 'Could not send the key.') };
        }
      }
      set({ dialNumber: `${get().dialNumber}${digit}`.slice(0, 20) });
      return { success: true };
    },
    backspace: () => set({ dialNumber: get().dialNumber.slice(0, -1) }),

    // ── Online / offline / pause ──────────────────────────────────────────────
    goOnline: async (lineId) => {
      if (!['offline', 'error'].includes(get().phase)) return { success: false };
      set({ ...initialState, panelOpen: get().panelOpen, dialNumber: get().dialNumber, phase: 'connecting' });
      try {
        const data = await callingService.goOnline(lineId);
        await startSip(data.sip, { onDropped: onPresenceDropped, onInvite });
        set({ phase: 'ready', line: data.line, sessionSid: data.sessionSid, currentSessionId: null });
        startKeepAlive();
        startIdlePoll();
        return { success: true };
      } catch (err) {
        const message = errorMessage(err, 'Could not go online.');
        await failConnection(/microphone|permission|NotAllowed/i.test(message)
          ? 'Please allow microphone access in your browser to make calls.'
          : message);
        return { success: false, error: get().error };
      }
    },

    goOffline: async () => {
      if (get().call) return { success: false, error: 'Finish the current call first.' };
      stopAllTimers();
      await stopSip();
      await callingService.goOffline().catch(() => {});
      set({ ...initialState, panelOpen: get().panelOpen, dialNumber: get().dialNumber });
      return { success: true };
    },

    /** Pause (stop taking calls) or resume. */
    setPaused: async (paused) => {
      set({ busy: 'availability' });
      try {
        await callingService.setAvailability(!paused);
        set({ busy: null, phase: paused ? 'paused' : 'ready' });
        return { success: true };
      } catch (err) {
        set({ busy: null });
        return { success: false, error: errorMessage(err, 'Could not change your status.') };
      }
    },

    // ── Outbound ──────────────────────────────────────────────────────────────
    /**
     * Calls a lead ({ leadId, name, phone }) or the typed number (must belong to a lead).
     */
    placeCall: async (target = null) => {
      if (get().phase !== 'ready') {
        return { success: false, error: get().phase === 'paused' ? 'Resume first to make a call.' : 'Go online first to make a call.' };
      }
      const phone = target?.phone || get().dialNumber;
      if (!target?.leadId && !phone) return { success: false, error: 'Enter a number to call.' };
      set({
        phase: 'dialing', panelOpen: true, error: null,
        dialNumber: phone || '',
        call: { leadId: target?.leadId || null, leadName: target?.name || null, phone, direction: 'outbound' },
      });
      try {
        const status = await callingService.getAgentStatus(liveSid(), false).catch(() => null);
        if (status?.currentSessionId) set({ currentSessionId: status.currentSessionId });
        const result = await callingService.dial(target?.leadId ? { leadId: target.leadId } : { phone }, liveSid());
        set({
          phase: 'on_call',
          call: {
            callId: result.call.call_id,
            callSid: result.callSid,
            sessionSid: result.sessionSid,
            leadId: result.call.lead_id,
            leadName: result.leadName || target?.name || null,
            phone: result.call.phone_number || phone,
            direction: 'outbound',
            startedAt: Date.now(),
            answeredAt: null,
            onHold: false,
          },
        });
        startCallPoll();
        return { success: true };
      } catch (err) {
        set({ phase: 'ready', call: null });
        refreshCallingStatus();
        return { success: false, error: errorMessage(err, 'The call could not be started.') };
      }
    },

    // ── Incoming ──────────────────────────────────────────────────────────────
    acceptIncoming: async () => {
      const { incoming } = get();
      if (!incoming) return { success: false };
      clearTimer('ring');
      set({ busy: 'accept' });
      try {
        const sid = liveSid();
        const result = await callingService.acceptIncoming(sid, incoming.callId || undefined);
        engine.invitation = null; // audio is already on the presence session
        set({
          busy: null, incoming: null, phase: 'on_call',
          call: {
            callId: incoming.callId, callSid: result.callSid, sessionSid: sid, leadId: incoming.leadId || null,
            leadName: incoming.leadName, phone: incoming.phone, direction: 'inbound',
            startedAt: incoming.startedAt, answeredAt: Date.now(), onHold: false,
          },
        });
        startCallPoll();
        if (incoming.callId) identifyCaller(incoming.callId);
        return { success: true };
      } catch (err) {
        set({ busy: null });
        return { success: false, error: errorMessage(err, 'Could not answer the call.') };
      }
    },

    declineIncoming: async () => {
      const { incoming } = get();
      if (!incoming) return { success: false };
      clearTimer('ring');
      if (engine.invitation) { engine.invitation.reject().catch(() => {}); engine.invitation = null; }
      set({ incoming: null, phase: 'ready' });
      try {
        await callingService.declineIncoming(liveSid(), incoming.callId || undefined, false);
        refreshCallingStatus();
        return { success: true };
      } catch (err) {
        return { success: false, error: errorMessage(err, 'Could not decline the call.') };
      }
    },

    // ── In-call controls ──────────────────────────────────────────────────────
    hangUp: async () => {
      const { call } = get();
      if (!call) return { success: false };
      clearTimer('callPoll');
      // Disconnecting a held call can leave it stuck: resume first.
      if (call.onHold) {
        await callingService.resume(call.sessionSid).catch(() => {});
        await sleep(500);
      }
      finishCall(call.answeredAt ? 'completed' : 'canceled');
      (async () => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try { await callingService.hangUp(call.sessionSid, call.callSid); return; } catch (_) { await sleep(1000); }
        }
      })();
      return { success: true };
    },

    toggleHold: async () => {
      const { call } = get();
      if (!call) return { success: false };
      set({ busy: 'hold' });
      try {
        if (call.onHold) await callingService.resume(call.sessionSid);
        else await callingService.hold(call.sessionSid);
        set({ busy: null, call: { ...get().call, onHold: !call.onHold } });
        return { success: true };
      } catch (err) {
        set({ busy: null });
        return { success: false, error: errorMessage(err, 'Could not change hold.') };
      }
    },

    toggleMute: () => {
      const muted = !get().muted;
      setMicEnabled(!muted);
      set({ muted });
    },

    // ── Transfer & conference ─────────────────────────────────────────────────
    loadTransferTargets: async () => {
      try { set({ transferTargets: await callingService.getTransferTargets() }); } catch (_) { set({ transferTargets: [] }); }
    },

    /** @param {{ type: 'agent'|'number', targetUserId?, phone? }} target */
    startTransfer: async (target) => {
      const { call } = get();
      if (!call) return { success: false };
      set({ busy: 'transfer' });
      try {
        const transfer = await callingService.startTransfer({ ...target, sessionSid: liveSid(), ...(call.callId ? { callId: call.callId } : {}) });
        set({ busy: null, transfer: { ...transfer, members: [] }, call: { ...get().call, onHold: true } });
        get().refreshTransferMembers();
        return { success: true };
      } catch (err) {
        const existing = err?.response?.data?.error?.details?.transfer;
        set({ busy: null, ...(existing ? { transfer: { ...existing, members: [] } } : {}) });
        return { success: false, error: errorMessage(err, 'Could not start the transfer.') };
      }
    },

    refreshTransferMembers: async () => {
      const { transfer } = get();
      if (!transfer) return;
      try {
        const members = await callingService.getTransferMembers(transfer.sessionSid);
        if (get().transfer) set({ transfer: { ...get().transfer, members } });
      } catch (_) { /* keep the last list */ }
    },

    toggleMemberMute: async (member) => {
      const { transfer } = get();
      if (!transfer) return { success: false };
      try {
        await callingService.muteTransferMember(transfer.sessionSid, member.id, !member.muted);
        await get().refreshTransferMembers();
        return { success: true };
      } catch (err) {
        return { success: false, error: errorMessage(err, 'Could not change mute.') };
      }
    },

    /** Hand the caller over and leave the call. */
    completeTransfer: async () => {
      set({ busy: 'transfer' });
      try {
        await callingService.completeTransfer();
        set({ busy: null, transfer: null });
        finishCall('completed');
        return { success: true };
      } catch (err) {
        set({ busy: null });
        return { success: false, error: errorMessage(err, 'Could not complete the transfer.') };
      }
    },

    /** Go back to the caller. */
    cancelTransfer: async () => {
      set({ busy: 'transfer' });
      try {
        await callingService.cancelTransfer();
        set({ busy: null, transfer: null, call: get().call && { ...get().call, onHold: false } });
        return { success: true };
      } catch (err) {
        set({ busy: null });
        return { success: false, error: errorMessage(err, 'Could not cancel the transfer.') };
      }
    },

    /** Everyone talks together. */
    startConference: async () => {
      set({ busy: 'transfer' });
      try {
        await callingService.startConference();
        set({ busy: null, transfer: get().transfer && { ...get().transfer, conferenced: true }, call: get().call && { ...get().call, onHold: false } });
        get().refreshTransferMembers();
        return { success: true };
      } catch (err) {
        set({ busy: null });
        return { success: false, error: errorMessage(err, 'Could not start the conference.') };
      }
    },

    // ── After the call ────────────────────────────────────────────────────────
    saveOutcome: async (outcome) => {
      const { lastCall } = get();
      if (!lastCall) return { success: false };
      set({ lastCall: null });
      try {
        await callingService.updateCallResult(lastCall.callId, { outcome });
        return { success: true };
      } catch (err) {
        return { success: false, error: errorMessage(err, 'Could not save the call result.') };
      }
    },

    dismissOutcome: () => set({ lastCall: null }),
    clearError: () => set({ error: null, phase: get().phase === 'error' ? 'offline' : get().phase }),
  };
});

// Leave the TCN session cleanly when the tab closes.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    if (engine.ua) stopSip();
  });
}

export default useSoftphoneStore;
