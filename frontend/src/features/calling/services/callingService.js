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

// ── Multi-Account TCN ──
export const addAccount = async (tenantId, account) => unwrap(await axiosClient.post(P.CALLING_ACCOUNTS(tenantId), account));
export const updateAccount = async (tenantId, accountId, changes) => unwrap(await axiosClient.put(P.CALLING_ACCOUNT(tenantId, accountId), changes));
export const removeAccount = async (tenantId, accountId) => unwrap(await axiosClient.delete(P.CALLING_ACCOUNT(tenantId, accountId)));
export const setDefaultAccount = async (tenantId, accountId) => unwrap(await axiosClient.post(P.CALLING_ACCOUNT_DEFAULT(tenantId, accountId)));
export const revealAccountSecrets = async (tenantId, accountId) => unwrap(await axiosClient.get(P.CALLING_ACCOUNT_REVEAL(tenantId, accountId)));

/** @param {{ accountId?, name, callerId, clientSid, series?, webhookSecret?, isDefault? }} line */
export const addLine = async (tenantId, line) => unwrap(await axiosClient.post(P.CALLING_LINES(tenantId), line));
export const updateLine = async (tenantId, lineId, changes) => unwrap(await axiosClient.patch(P.CALLING_LINE(tenantId, lineId), changes));
export const removeLine = async (tenantId, lineId) => unwrap(await axiosClient.delete(P.CALLING_LINE(tenantId, lineId)));
export const setDefaultLine = async (tenantId, lineId) => unwrap(await axiosClient.post(P.CALLING_LINE_DEFAULT(tenantId, lineId)));

/** Auto dialer (TCN Lead Drip) settings. A blank `token` keeps the saved one. */
export const saveDialerSettings = async (tenantId, settings) => unwrap(await axiosClient.put(P.CALLING_DIALER(tenantId), settings));

// ── Super Admin Tenant Users & Softphone Accounts ──
export const listTenantUsers = async (tenantId) => unwrap(await axiosClient.get(P.CALLING_TENANT_USERS(tenantId)));
export const getUserSoftphone = async (tenantId, userId) => unwrap(await axiosClient.get(P.CALLING_USER_SOFTPHONE(tenantId, userId)));
export const saveUserSoftphone = async (tenantId, userId, data) => unwrap(await axiosClient.put(P.CALLING_USER_SOFTPHONE(tenantId, userId), data));
export const connectUserLine = async (tenantId, userId, lineId) => unwrap(await axiosClient.post(P.CALLING_USER_LINE_CONNECT(tenantId, userId, lineId)));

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

const cleanSid = (sessionSid) =>
  sessionSid && sessionSid !== 'null' && sessionSid !== 'undefined' && String(sessionSid).trim() !== '' && String(sessionSid).trim() !== '0'
    ? String(sessionSid).trim()
    : undefined;

/** @returns {Promise<{ statusDesc, currentSessionId, keepAliveSucceeded, paused }>} */
export const getAgentStatus = async (sessionSid, keepAlive = false) => {
  const sid = cleanSid(sessionSid);
  return unwrap(await axiosClient.post(T.CALLING_AGENT_STATUS, { ...(sid ? { sessionSid: sid } : {}), keepAlive }));
};

export const setReady = async (sessionSid) => {
  const sid = cleanSid(sessionSid);
  return unwrap(await axiosClient.post(T.CALLING_READY, { ...(sid ? { sessionSid: sid } : {}) }));
};

export const setAvailability = async (available) => unwrap(await axiosClient.post(T.CALLING_AVAILABILITY, { available }));

/**
 * Dial a lead, or a typed number that belongs to a lead.
 * @param {{ leadId?: string, phone?: string }} target
 * @returns {Promise<{ call, callSid, sessionSid, leadName }>}
 */
export const dial = async (target, sessionSid) => {
  const sid = cleanSid(sessionSid);
  return unwrap(await axiosClient.post(T.CALLING_CALLS, { ...target, ...(sid ? { sessionSid: sid } : {}) }));
};

/** callLogId (our call log) lets the server add up time on hold. */
export const hold = async (sessionSid, callLogId) => {
  const sid = cleanSid(sessionSid);
  return unwrap(await axiosClient.post(T.CALLING_HOLD, { ...(sid ? { sessionSid: sid } : {}), ...(callLogId ? { callLogId } : {}) }));
};

export const resume = async (sessionSid, callLogId) => {
  const sid = cleanSid(sessionSid);
  return unwrap(await axiosClient.post(T.CALLING_RESUME, { ...(sid ? { sessionSid: sid } : {}), ...(callLogId ? { callLogId } : {}) }));
};

export const keypad = async (sessionSid, digit) => {
  const sid = cleanSid(sessionSid);
  return unwrap(await axiosClient.post(T.CALLING_KEYPAD, { ...(sid ? { sessionSid: sid } : {}), digit }));
};

export const hangUp = async (sessionSid, callSid) => {
  const sid = cleanSid(sessionSid);
  return unwrap(await axiosClient.post(T.CALLING_HANG_UP, { ...(sid ? { sessionSid: sid } : {}), ...(callSid ? { callSid: String(callSid) } : {}) }));
};

/** @param {{ status?: string, outcome?: string }} result */
/** @param {{ status?, outcome?, reason?, endedBy?: 'agent'|'customer'|'system', sipCode? }} result */
export const updateCallResult = async (callId, result) => unwrap(await axiosClient.patch(T.CALLING_CALL(callId), result));
/** @returns {Promise<{ call, events, transfers }>} everything that happened on one call */
export const getCallTimeline = async (callId) => unwrap(await axiosClient.get(T.CALLING_CALL_TIMELINE(callId)));

/** Recording as a playable blob URL (the request needs the login token). */
export const getRecordingUrl = async (callId) => {
  const response = await axiosClient.get(T.CALLING_RECORDING(callId), { responseType: 'blob' });
  return URL.createObjectURL(response.data);
};

// ── Incoming calls & auto dialer connects ────────────────────────────────────

/** @param {{ source: 'sip'|'pbx'|'dialer', phone?: string }} ring -> call log */
export const registerIncoming = async (ring) => unwrap(await axiosClient.post(T.CALLING_INCOMING, ring));
export const acceptIncoming = async (sessionSid, callId) => unwrap(await axiosClient.post(T.CALLING_INCOMING_ACCEPT, { sessionSid, callId }));
/** reason (missed only): 'not_picked' | 'caller_hung_up' */
export const declineIncoming = async (sessionSid, callId, missed = false, reason) =>
  unwrap(await axiosClient.post(T.CALLING_INCOMING_DECLINE, { sessionSid, callId, missed, ...(reason ? { reason } : {}) }));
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
/** Leads page shortcut: a new campaign with these leads. -> { campaignId, queued, skipped } */
export const pushToDialer = async (leadIds, name) => unwrap(await axiosClient.post(T.CALLING_AUTO_DIALER, { leadIds, name }));

// ── Auto dialer campaigns (Communication -> Auto Dialer) ─────────────────────

/** @returns {Promise<{ ready, message?, columns: string[], phoneColumn?, maxRows }>} */
export const getDialerSetup = async () => unwrap(await axiosClient.get(T.DIALER_SETUP));
export const listDialerCampaigns = async () => unwrap(await axiosClient.get(T.DIALER_CAMPAIGNS));
/** @param {{ name: string, description?: string }} campaign */
export const createDialerCampaign = async (campaign) => unwrap(await axiosClient.post(T.DIALER_CAMPAIGNS, campaign));
/** @returns {Promise<{ campaignId, name, status, stats, uploads }>} */
export const getDialerCampaign = async (campaignId) => unwrap(await axiosClient.get(T.DIALER_CAMPAIGN(campaignId)));
export const archiveDialerCampaign = async (campaignId) => unwrap(await axiosClient.post(T.DIALER_CAMPAIGN_ARCHIVE(campaignId)));
/** @param {{ status?, search?, page?, limit? }} query */
export const listDialerContacts = async (campaignId, query = {}) =>
  unwrap(await axiosClient.get(T.DIALER_CAMPAIGN_CONTACTS(campaignId), { params: query }));
/** Step 1: send the Excel/CSV file. -> { uploadId, headers, sampleRows, columns, suggestedMap, totalRows } */
export const uploadDialerFile = async (campaignId, file) => {
  const form = new FormData();
  form.append('file', file);
  return unwrap(await axiosClient.post(T.DIALER_CAMPAIGN_UPLOADS(campaignId), form, { headers: { 'Content-Type': 'multipart/form-data' } }));
};
/** Step 2: which file column fills each column. -> { queued, invalid, duplicates, errors } */
export const confirmDialerUpload = async (campaignId, uploadId, { columnMap, createLeads }) =>
  unwrap(await axiosClient.post(T.DIALER_UPLOAD_CONFIRM(campaignId, uploadId), { columnMap, createLeads }));
export const addLeadsToDialerCampaign = async (campaignId, leadIds) =>
  unwrap(await axiosClient.post(T.DIALER_CAMPAIGN_LEADS(campaignId), { leadIds }));
/** Results as a CSV file (Blob). */
export const exportDialerCampaign = async (campaignId) =>
  (await axiosClient.get(T.DIALER_CAMPAIGN_EXPORT(campaignId), { responseType: 'blob' })).data;

// ── Call Logs ────────────────────────────────────────────────────────────────

export const getCallLogs = async (params = {}) => unwrap(await axiosClient.get(T.CALLING_LOGS, { params }));
export const getCallLogsFilters = async () => unwrap(await axiosClient.get(T.CALLING_LOGS_FILTERS));
export const bulkDownloadRecordings = async (data = {}) => unwrap(await axiosClient.post(T.CALLING_BULK_DOWNLOAD, data));

export const callingService = {
  listTenants,
  getTenantSetup,
  saveConfig,
  setPaused,
  removeConfig,
  addAccount,
  updateAccount,
  removeAccount,
  setDefaultAccount,
  revealAccountSecrets,
  addLine,
  updateLine,
  removeLine,
  setDefaultLine,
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
  getCallTimeline,
  getRecordingUrl,
  saveDialerSettings,
  listTenantUsers,
  getUserSoftphone,
  saveUserSoftphone,
  connectUserLine,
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
  getDialerSetup,
  listDialerCampaigns,
  createDialerCampaign,
  getDialerCampaign,
  archiveDialerCampaign,
  listDialerContacts,
  uploadDialerFile,
  confirmDialerUpload,
  addLeadsToDialerCampaign,
  exportDialerCampaign,
  getCallLogs,
  getCallLogsFilters,
  bulkDownloadRecordings,
};

export default callingService;
