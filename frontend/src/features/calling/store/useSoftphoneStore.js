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
// ~30 s of failed status checks during a call = the call is lost.
const LOST_CALL_POLL_FAILURES = 15;
const ON_CALL_STATES = new Set(['INCALL', 'TALKING', 'PEERED']);
const IDLE_STATES = new Set(['READY', 'AVAILABLE', 'PREPARING_AFTER_PAUSE']);
const DEAD_STATES = new Set(['DISCONNECTED', 'LOGGED_OUT']);
const PAUSED_STATES = new Set(['PAUSED', 'UNAVAILABLE', 'UNAVALIABLE']); // TCN sends PAUSED or UNAVAILABLE/UNAVALIABLE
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
  pollFailures: 0,
  // The browser's phone connection broke during the current call.
  presenceLost: false,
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
    const existing = document.getElementById('calling-remote-audio');
    engine.audio = existing || document.createElement('audio');
    engine.audio.autoplay = true;
    engine.audio.id = 'calling-remote-audio';
    if (!engine.audio.parentNode) {
      document.body.appendChild(engine.audio);
    }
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
      if (!settled) {
        settled = true;
        reject(new Error('The phone connection timed out. Please check your network and try again.'));
      }
    }, SIP_TIMEOUT_MS);

    // Pre-flight check for microphone access in browser
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          // Release initial mic test stream
          stream.getTracks().forEach((track) => track.stop());
          connectSip();
        })
        .catch((micErr) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(
              new Error(
                'Microphone access is blocked in this browser. Please allow microphone permissions in the URL bar to connect.'
              )
            );
          }
        });
    } else if (typeof window !== 'undefined' && !window.isSecureContext) {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(
          new Error(
            'Browser audio requires a secure HTTPS or localhost origin. Please allow microphone access or visit via localhost.'
          )
        );
      }
    } else {
      connectSip();
    }

    function connectSip() {
      engine.ua = new UserAgent({
        uri: UserAgent.makeURI(`sip:${username}@${domain}`),
        transportOptions: { server, keepAliveInterval: 20 },
        authorizationUsername: username,
        authorizationPassword: password,
        logLevel: 'error',
        sessionDescriptionHandlerFactoryOptions: {
          constraints: {
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          },
          peerConnectionConfiguration: { iceServers: STUN_SERVERS },
        },
        delegate: { onInvite },
      });

      engine.ua
        .start()
        .then(() => {
          const inviter = new Inviter(engine.ua, UserAgent.makeURI(`sip:${dialUrl}@${domain}`));
          engine.presence = inviter;
          inviter.stateChange.addListener((state) => {
            if (state === SessionState.Established) {
              attachRemoteAudio(inviter);
              if (!settled) {
                settled = true;
                clearTimeout(timeout);
                resolve();
              }
            } else if (state === SessionState.Terminated) {
              if (!settled) {
                settled = true;
                clearTimeout(timeout);
                reject(
                  new Error(
                    'The TCN phone gateway closed the connection. If TCN Operator is open in another tab, please close it first.'
                  )
                );
              } else {
                onDropped();
              }
            }
          });
          inviter.invite().catch((err) => {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              reject(err);
            }
          });
        })
        .catch((err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(err);
          }
        });
    }
  });
}

// ── Store ────────────────────────────────────────────────────────────────────

const initialState = {
  phase: 'offline',
  line: null,
  selectedLineId: null,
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
    try { sessionStorage.removeItem('tcn_agent_online'); } catch (_) {}
    stopAllTimers();
    await stopSip();
    callingService.goOffline().catch(() => {});
    set({ ...initialState, panelOpen: get().panelOpen, dialNumber: get().dialNumber, phase: 'error', error: message });
  }

  /** Presence SIP dropped. Never reconnect mid-call: that would cut the audio. */
  function onPresenceDropped() {
    if (get().call) {
      engine.presenceLost = true;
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
      if (!call) {
        if (phase === 'ready' && (PAUSED_STATES.has(status.statusDesc) || status.paused)) {
          set({ phase: 'paused' });
        } else if (phase === 'paused' && IDLE_STATES.has(status.statusDesc)) {
          set({ phase: 'ready' });
        }
      }
      const dead = DEAD_STATES.has(status.statusDesc);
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

  /**
   * Records the result, closes the call in the UI and starts wrap-up.
   * @param {string} status completed | no_answer | canceled | dropped ...
   * @param {{ endedBy?: 'agent'|'customer'|'system', reason?: string, sipCode?: number }} [how]
   */
  async function finishCall(status, how = {}) {
    clearTimer('callPoll');
    const { call, transfer } = get();
    if (!call) return;
    set({
      call: null, transfer: null, muted: false, phase: 'wrap_up',
      lastCall: call.callId ? { callId: call.callId, leadName: call.leadName || call.phone, result: null } : null,
    });
    setMicEnabled(true);
    if (transfer) callingService.forgetTransfer().catch(() => {});
    if (call.callId) {
      const payload = { status, ...how };
      if (!(payload.sipCode > 0)) delete payload.sipCode;
      callingService.updateCallResult(call.callId, payload)
        .then((saved) => {
          const { lastCall } = get();
          if (lastCall?.callId === call.callId && saved) {
            set({ lastCall: { ...lastCall, result: { status: saved.call_status, reason: saved.end_reason } } });
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('calling:status-changed'));
          }
        })
        .catch(() => {});
    }
    if (engine.presenceLost) {
      // The phone connection is gone: no wrap-up, the agent has to go online again.
      engine.presenceLost = false;
      failConnection('Your phone connection dropped during the call. Select "Go online" to reconnect.');
      return;
    }
    startWrapUpMonitor();
    refreshCallingStatus();
  }

  /** Every 2 s during a call: detect answered (outbound) and the other side hanging up. */
  function startCallPoll() {
    clearTimer('callPoll');
    engine.onCallStreak = 0;
    engine.pollFailures = 0;
    engine.callStartedAt = Date.now();
    engine.timers.callPoll = setInterval(async () => {
      const { call } = get();
      if (!call) { clearTimer('callPoll'); return; }
      try {
        const status = await callingService.getAgentStatus(call.sessionSid, false);
        engine.pollFailures = 0;
        if (status.currentSessionId) set({ currentSessionId: status.currentSessionId });
        const state = status.statusDesc;
        // How it ended: our connection broke, TCN lost the other side, or the line went idle.
        const ended = (answered) => {
          if (engine.presenceLost) return ['dropped', { endedBy: 'system', reason: 'connection_lost' }];
          if (answered && status.lostCall) return ['dropped', { endedBy: 'system', reason: 'network_error' }];
          if (answered) return ['completed', { endedBy: 'customer' }];
          return ['no_answer', { endedBy: 'system', sipCode: status.lastSipCode }];
        };
        if (ON_CALL_STATES.has(state)) {
          // TCN briefly reports INCALL while an outbound call is still ringing: wait for 2 polls in a row.
          engine.onCallStreak += 1;
          if (engine.onCallStreak >= 2 && !call.answeredAt) {
            set({ call: { ...call, answeredAt: Date.now() } });
            callingService.updateCallResult(call.callId, { status: 'answered' }).catch(() => {});
          }
        } else {
          engine.onCallStreak = 0;
          if (state === 'WRAPUP') finishCall(...ended(Boolean(call.answeredAt)));
          else if (IDLE_STATES.has(state) && (call.answeredAt || Date.now() - engine.callStartedAt > 10000)) {
            finishCall(...ended(Boolean(call.answeredAt)));
          }
        }
      } catch (_) {
        // No answer from the server for ~30 s: the network is down, the call is lost.
        engine.pollFailures = (engine.pollFailures || 0) + 1;
        if (engine.pollFailures >= LOST_CALL_POLL_FAILURES) {
          finishCall('dropped', { endedBy: 'system', reason: 'connection_lost' });
        }
      }
    }, CALL_POLL_MS);
  }

  /** Fills in the caller once TCN says who it is. */
  async function identifyCaller(callId) {
    try {
      const caller = await callingService.lookupCaller(liveSid(), callId);
      const patch = (item) => (item && item.callId === callId
        ? {
          ...item,
          phone: caller.phone || item.phone,
          leadName: caller.name || item.leadName,
          leadId: caller.leadId || item.leadId,
          // Auto dialer call: which campaign it came from.
          campaignName: caller.campaign?.name || item.campaignName || null,
        }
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
          if ((IDLE_STATES.has(status.statusDesc) || status.statusDesc === 'WRAPUP') && get().incoming) missIncoming('caller_hung_up');
        } catch (_) { /* next tick */ }
      }, CALL_POLL_MS);
    }
  }

  /** @param {'not_picked'|'caller_hung_up'} reason */
  async function missIncoming(reason = 'not_picked') {
    clearTimer('ring');
    const { incoming } = get();
    if (!incoming) return;
    if (engine.invitation) { engine.invitation.reject().catch(() => {}); engine.invitation = null; }
    set({ incoming: null, phase: 'ready' });
    callingService.declineIncoming(liveSid(), incoming.callId || undefined, true, reason).catch(() => {});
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
      // Already on a call: log it as missed so the caller isn't lost.
      if (get().call || get().incoming) {
        const phone = callerFromInvitation(invitation);
        callingService.registerIncoming({ source: 'sip', busy: true, ...(phone ? { phone } : {}) }).catch(() => {});
      }
      return;
    }
    engine.invitation = invitation;
    invitation.stateChange.addListener((state) => {
      // Caller hung up before we accepted.
      if (state === SessionState.Terminated && get().incoming && engine.invitation === invitation) missIncoming('caller_hung_up');
    });
    handleIncoming('sip', callerFromInvitation(invitation));
  }

  return {
    ...initialState,
    panelOpen: false,
    dialNumber: '',

    // ── Panel & dial pad ──────────────────────────────────────────────────────
    openPanel: (target) => {
      const isObj = target && typeof target === 'object';
      const number = isObj ? (target.phone || target.phoneNumber) : target;
      const leadId = isObj ? (target.leadId || target.lead_id) : null;
      const leadName = isObj ? (target.name || target.leadName) : null;
      set({
        panelOpen: true,
        ...(number ? { dialNumber: String(number) } : {}),
        callLead: (leadId || leadName) ? { leadId, leadName, phone: number } : (get().callLead || null),
      });
    },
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
    setSelectedLineId: (selectedLineId) => set({ selectedLineId }),

    goOnline: async (lineId) => {
      if (!['offline', 'error'].includes(get().phase)) return { success: false };
      const targetLineId = lineId || get().selectedLineId;
      set({ ...initialState, panelOpen: get().panelOpen, dialNumber: get().dialNumber, selectedLineId: targetLineId, phase: 'connecting' });
      try {
        const data = await callingService.goOnline(targetLineId);
        engine.presenceLost = false;
        await startSip(data.sip, { onDropped: onPresenceDropped, onInvite });
        set({
          phase: 'ready',
          line: data.line,
          sessionSid: data.sessionSid,
          selectedLineId: data.line?.lineId || targetLineId,
          currentSessionId: null,
        });
        try { sessionStorage.setItem('tcn_agent_online', 'true'); } catch (_) {}
        startKeepAlive();
        startIdlePoll();
        return { success: true };
      } catch (err) {
        const message = errorMessage(err, 'Could not go online.');
        let friendlyMessage = message;
        if (/microphone|permission|NotAllowed/i.test(message)) {
          friendlyMessage = 'Please allow microphone access in your browser to make calls.';
        } else if (/1006|WebSocket closed/i.test(message)) {
          friendlyMessage = 'Connection closed (code 1006). Please ensure microphone permission is allowed in your browser and close any open TCN Operator or other CRM softphone tabs.';
        }
        await failConnection(friendlyMessage);
        return { success: false, error: get().error };
      }
    },

    goOffline: async () => {
      if (get().call) return { success: false, error: 'Finish the current call first.' };
      try { sessionStorage.removeItem('tcn_agent_online'); } catch (_) {}
      stopAllTimers();
      await stopSip();
      await callingService.goOffline().catch(() => {});
      set({ ...initialState, panelOpen: get().panelOpen, dialNumber: get().dialNumber, selectedLineId: get().selectedLineId });
      return { success: true };
    },

    switchLine: async (newLineId) => {
      if (get().call) return { success: false, error: 'Finish the current call first.' };
      set({ selectedLineId: newLineId });
      await get().goOffline();
      return await get().goOnline(newLineId);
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
      const activeLead = target || get().callLead;
      const phone = activeLead?.phone || get().dialNumber;
      const leadId = activeLead?.leadId || activeLead?.lead_id || null;
      const leadName = activeLead?.name || activeLead?.leadName || null;

      if (!leadId && !phone) return { success: false, error: 'Enter a number to call.' };

      // If currently connecting in background (e.g. page load auto-reconnect), wait for it to finish
      if (get().phase === 'connecting') {
        const start = Date.now();
        while (get().phase === 'connecting' && Date.now() - start < 10000) {
          await sleep(200);
        }
      }

      // If offline, in error, or sessionSid is not active yet, connect first
      if (['offline', 'error'].includes(get().phase) || !get().sessionSid) {
        set({ phase: 'connecting', panelOpen: true, dialNumber: phone || '' });
        const onlineRes = await get().goOnline();
        if (!onlineRes?.success) {
          return { success: false, error: onlineRes?.error || 'Could not connect to phone service. Check your TCN login.' };
        }
      }

      if (get().phase === 'paused') {
        return { success: false, error: 'Resume first to make a call.' };
      }
      set({
        phase: 'dialing', panelOpen: true, error: null,
        dialNumber: phone || '',
        call: { leadId, leadName, phone, direction: 'outbound' },
      });
      try {
        const status = await callingService.getAgentStatus(liveSid(), false).catch(() => null);
        if (status?.currentSessionId) set({ currentSessionId: status.currentSessionId });
        const result = await callingService.dial(leadId ? { leadId } : { phone }, liveSid());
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
        set({ phase: get().sessionSid ? 'ready' : 'offline', call: null });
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
        await callingService.resume(call.sessionSid, call.callId).catch(() => {});
        await sleep(500);
      }
      finishCall(call.answeredAt ? 'completed' : 'canceled', { endedBy: 'agent' });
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
        if (call.onHold) await callingService.resume(call.sessionSid, call.callId);
        else await callingService.hold(call.sessionSid, call.callId);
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
        if (/unable to unhold caller|already active/i.test(err?.response?.data?.error?.message || err?.message || '')) {
          await get().refreshTransferMembers();
          return { success: true };
        }
        return { success: false, error: errorMessage(err, 'Could not change mute.') };
      }
    },

    /** Hand the caller over and leave the call. */
    completeTransfer: async () => {
      set({ busy: 'transfer' });
      try {
        await callingService.completeTransfer();
        set({ busy: null, transfer: null });
        finishCall('completed', { endedBy: 'agent' });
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
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('calling:status-changed'));
        }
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
