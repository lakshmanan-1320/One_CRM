/**
 * frontend/src/features/calling/services/callingService.js
 *
 * Calling API: Super Admin setup, Client Admin on/off, each caller's phone
 * line connection, the softphone's agent actions and call results.
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

const unwrap = (response) => response.data?.data ?? response.data;
const P = ENDPOINTS.PLATFORM;
const T = ENDPOINTS.TENANT;

// ── Super Admin setup ────────────────────────────────────────────────────────

/** All companies with their Calling status. */
export const listTenants = async () => unwrap(await axiosClient.get(P.CALLING_TENANTS));

/** @returns {Promise<{ tenant, callingEnabled, config, lines, agents, redirectUri, defaults }>} */
export const getTenantSetup = async (tenantId) => unwrap(await axiosClient.get(P.CALLING_TENANT(tenantId)));

/** A blank `clientSecret` keeps the saved one. */
export const saveConfig = async (tenantId, config) => unwrap(await axiosClient.put(P.CALLING_CONFIG(tenantId), config));
export const setPaused = async (tenantId, paused) => unwrap(await axiosClient.patch(P.CALLING_CONFIG_PAUSE(tenantId), { paused }));
export const removeConfig = async (tenantId) => unwrap(await axiosClient.delete(P.CALLING_CONFIG(tenantId)));

/** @param {{ name, callerId, clientSid, webhookSecret?, isDefault? }} line */
export const addLine = async (tenantId, line) => unwrap(await axiosClient.post(P.CALLING_LINES(tenantId), line));
export const updateLine = async (tenantId, lineId, changes) => unwrap(await axiosClient.patch(P.CALLING_LINE(tenantId, lineId), changes));
export const removeLine = async (tenantId, lineId) => unwrap(await axiosClient.delete(P.CALLING_LINE(tenantId, lineId)));

/** Auto dialer (TCN Lead Drip) settings. A blank `token` keeps the saved one. */
export const saveDialerSettings = async (tenantId, settings) => unwrap(await axiosClient.put(P.CALLING_DIALER(tenantId), settings));

// ── Workspace ────────────────────────────────────────────────────────────────

/** @returns {Promise<{ enabled, status, access, lines, canConnect, canCall, canActivate, message }>} */
export const getStatus = async () => unwrap(await axiosClient.get(T.CALLING_STATUS));
export const activate = async () => unwrap(await axiosClient.post(T.CALLING_ACTIVATE));
export const deactivate = async () => unwrap(await axiosClient.post(T.CALLING_DEACTIVATE));
export const getTeam = async () => unwrap(await axiosClient.get(T.CALLING_TEAM));

/** @returns {Promise<{ authorizationUrl: string }>} TCN sign-in page for this line. */
export const startConnect = async (lineId) => unwrap(await axiosClient.post(T.CALLING_LINE_CONNECT(lineId)));
export const disconnectLine = async (lineId) => unwrap(await axiosClient.delete(T.CALLING_LINE_CONNECT(lineId)));
/** TCN routes call-backs to an agent by extension number. */
export const setExtension = async (lineId, extension) => unwrap(await axiosClient.put(T.CALLING_LINE_EXTENSION(lineId), { extension }));

// ── Softphone (agent actions run on the server with the caller's own TCN login) ──

/** @returns {Promise<{ sessionSid, line, sip: { username, password, dialUrl, domain, server } }>} */
export const goOnline = async (lineId) => unwrap(await axiosClient.post(T.CALLING_ONLINE, { lineId }));
export const goOffline = async () => unwrap(await axiosClient.post(T.CALLING_OFFLINE));

/** @returns {Promise<{ statusDesc, currentSessionId, keepAliveSucceeded, paused }>} */
export const getAgentStatus = async (sessionSid, keepAlive = false) =>
  unwrap(await axiosClient.post(T.CALLING_AGENT_STATUS, { sessionSid, keepAlive }));
export const setReady = async (sessionSid) => unwrap(await axiosClient.post(T.CALLING_READY, { sessionSid }));
export const setAvailability = async (available) => unwrap(await axiosClient.post(T.CALLING_AVAILABILITY, { available }));

/**
 * Dial a lead, or a typed number that belongs to a lead.
 * @param {{ leadId?: string, phone?: string }} target
 * @returns {Promise<{ call, callSid, sessionSid, leadName }>}
 */
export const dial = async (target, sessionSid) => unwrap(await axiosClient.post(T.CALLING_CALLS, { ...target, sessionSid }));
export const hold = async (sessionSid) => unwrap(await axiosClient.post(T.CALLING_HOLD, { sessionSid }));
export const resume = async (sessionSid) => unwrap(await axiosClient.post(T.CALLING_RESUME, { sessionSid }));
export const keypad = async (sessionSid, digit) => unwrap(await axiosClient.post(T.CALLING_KEYPAD, { sessionSid, digit }));
export const hangUp = async (sessionSid, callSid) => unwrap(await axiosClient.post(T.CALLING_HANG_UP, { sessionSid, callSid }));

/** @param {{ status?: string, outcome?: string }} result */
export const updateCallResult = async (callId, result) => unwrap(await axiosClient.patch(T.CALLING_CALL(callId), result));

/** Recording as a playable blob URL (the request needs the login token). */
export const getRecordingUrl = async (callId) => {
  const response = await axiosClient.get(T.CALLING_RECORDING(callId), { responseType: 'blob' });
  return URL.createObjectURL(response.data);
};

// ── Incoming calls & auto dialer connects ────────────────────────────────────

/** @param {{ source: 'sip'|'pbx'|'dialer', phone?: string }} ring -> call log */
export const registerIncoming = async (ring) => unwrap(await axiosClient.post(T.CALLING_INCOMING, ring));
export const acceptIncoming = async (sessionSid, callId) => unwrap(await axiosClient.post(T.CALLING_INCOMING_ACCEPT, { sessionSid, callId }));
export const declineIncoming = async (sessionSid, callId, missed = false) =>
  unwrap(await axiosClient.post(T.CALLING_INCOMING_DECLINE, { sessionSid, callId, missed }));
/** @returns {Promise<{ phone, name, leadId, callSid, callType }>} */
export const lookupCaller = async (sessionSid, callId) => unwrap(await axiosClient.post(T.CALLING_INCOMING_CALLER, { sessionSid, callId }));

// ── Transfer & conference ────────────────────────────────────────────────────

export const getTransferTargets = async () => unwrap(await axiosClient.get(T.CALLING_TRANSFER_TARGETS));
export const getOpenTransfer = async () => unwrap(await axiosClient.get(T.CALLING_TRANSFER_CURRENT));
/** @param {{ type: 'agent'|'number', targetUserId?, phone?, sessionSid, callId? }} transfer */
export const startTransfer = async (transfer) => unwrap(await axiosClient.post(T.CALLING_TRANSFER_START, transfer));
export const getTransferMembers = async (sessionSid) => unwrap(await axiosClient.post(T.CALLING_TRANSFER_MEMBERS, { sessionSid }));
export const muteTransferMember = async (sessionSid, memberId, mute) =>
  unwrap(await axiosClient.post(T.CALLING_TRANSFER_MUTE, { sessionSid, memberId, mute }));
export const completeTransfer = async () => unwrap(await axiosClient.post(T.CALLING_TRANSFER_COMPLETE));
export const cancelTransfer = async () => unwrap(await axiosClient.post(T.CALLING_TRANSFER_CANCEL));
export const startConference = async () => unwrap(await axiosClient.post(T.CALLING_TRANSFER_CONFERENCE));
export const forgetTransfer = async () => unwrap(await axiosClient.post(T.CALLING_TRANSFER_FORGET));

// ── Auto dialer ──────────────────────────────────────────────────────────────

/** @returns {Promise<{ campaignId, sent, skipped }>} */
export const pushToDialer = async (leadIds, name) => unwrap(await axiosClient.post(T.CALLING_AUTO_DIALER, { leadIds, name }));

export const callingService = {
  listTenants,
  getTenantSetup,
  saveConfig,
  setPaused,
  removeConfig,
  addLine,
  updateLine,
  removeLine,
  getStatus,
  activate,
  deactivate,
  getTeam,
  startConnect,
  disconnectLine,
  goOnline,
  goOffline,
  getAgentStatus,
  setReady,
  setAvailability,
  dial,
  hold,
  resume,
  keypad,
  hangUp,
  updateCallResult,
  getRecordingUrl,
  saveDialerSettings,
  setExtension,
  registerIncoming,
  acceptIncoming,
  declineIncoming,
  lookupCaller,
  getTransferTargets,
  getOpenTransfer,
  startTransfer,
  getTransferMembers,
  muteTransferMember,
  completeTransfer,
  cancelTransfer,
  startConference,
  forgetTransfer,
  pushToDialer,
};

export default callingService;
