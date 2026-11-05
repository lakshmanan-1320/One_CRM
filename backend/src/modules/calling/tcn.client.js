/**
 * src/modules/calling/tcn.client.js
 *
 * The only file that talks to TCN (Cleartouch). HTTP only, no business rules.
 * URLs come from the company's config row, so another TCN region needs no code change.
 *
 *   OAuth:     authorize URL, code -> tokens, refresh -> access token
 *   Operator:  POST {api_base_url}/api/... with the agent's Bearer token
 *
 * Request shapes follow the Insight CRM integration guide (working Laravel code)
 * and the Cleartouch "TCN Operator API's" document.
 */

const DEFAULT_TIMEOUT_MS = 8000;

class TcnError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, status?: number|null, retryable?: boolean, body?: any }} details
   */
  constructor(message, { code = 'TCN_ERROR', status = null, retryable = false, body = null } = {}) {
    super(message);
    this.name = 'TcnError';
    this.code = code;
    this.providerStatus = status;
    this.retryable = retryable;
    this.body = body;
  }
}

function errorText(body, status) {
  if (!body || typeof body !== 'object') return body ? String(body).slice(0, 300) : `HTTP ${status}`;
  return String(body.message || body.error_description || body.error || body.details || `HTTP ${status}`).slice(0, 300);
}

async function request(url, { method = 'POST', headers = {}, body, timeout = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let response;
  try {
    response = await fetch(url, { method, headers, body, signal: controller.signal });
  } catch (err) {
    const timedOut = err.name === 'AbortError';
    throw new TcnError(timedOut ? 'TCN did not respond in time.' : `Could not reach TCN: ${err.message}`, {
      code: timedOut ? 'TCN_TIMEOUT' : 'TCN_UNREACHABLE',
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (_) { data = { raw: text }; }
  return { status: response.status, data };
}

// ── OAuth (one sign-in per agent) ────────────────────────────────────────────

/** URL of TCN's sign-in page. `state` comes back unchanged to the callback. */
function buildAuthorizeUrl(config, { clientId, redirectUri, state, billingId, username }) {
  let rawAuthUrl = config.auth_url || 'https://auth.tcn.com/auth';
  // Strip any accidental tenant-subpath prefix (e.g. /sgp-2003388/auth -> /auth)
  if (rawAuthUrl.includes('.tcn.com') && rawAuthUrl.endsWith('/auth')) {
    rawAuthUrl = 'https://auth.tcn.com/auth';
  }
  const url = new URL(rawAuthUrl);
  const searchObj = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'offline_access openid profile',
    state,
    ...(config.audience ? { audience: config.audience } : {}),
  };

  // TCN's login form reads ?billingId=... and ?username=... to auto-fill inputs
  const effectiveBillingId = billingId || config.billing_id || config.client_sid;
  if (effectiveBillingId) {
    const raw = String(effectiveBillingId).trim();
    searchObj.billingId = raw.toUpperCase().startsWith('SGP-') ? raw.toUpperCase() : `SGP-${raw.replace(/\D/g, '')}`;
  }
  if (username) {
    searchObj.username = String(username).trim();
  }

  url.search = new URLSearchParams(searchObj).toString();
  return url.toString();
}

async function tokenRequest(config, params) {
  const audience = config.audience || 'https://api.bom.tcn.com/';
  const { status, data } = await request(config.token_url || 'https://auth.tcn.com/oauth/token', {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ ...params, ...(audience ? { audience } : {}) }).toString(),
  });
  if (status !== 200 || !data.access_token) {
    throw new TcnError(errorText(data, status), {
      code: status === 400 || status === 401 || status === 403 ? 'TCN_AUTH_REJECTED' : 'TCN_AUTH_FAILED',
      status,
      body: data,
    });
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresIn: Math.max(60, Number(data.expires_in) || 3600),
  };
}

function exchangeCode(config, { clientId, clientSecret, code, redirectUri }) {
  return tokenRequest(config, {
    grant_type: 'authorization_code',
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    scope: 'offline_access',
  });
}

function refreshAccessToken(config, { clientId, clientSecret, refreshToken }) {
  return tokenRequest(config, {
    grant_type: 'refresh_token',
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  });
}

// ── Operator API (agent's Bearer token) ──────────────────────────────────────

async function api(config, token, path, body = {}, { timeout, query } = {}) {
  const url = new URL(`${config.api_base_url.replace(/\/$/, '')}${path}`);
  Object.entries(query || {}).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  const { status, data } = await request(url, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
    timeout,
  });
  if (status === 401) throw new TcnError('TCN sign-in has expired.', { code: 'TCN_TOKEN_EXPIRED', status, body: data });
  if (status >= 300) {
    throw new TcnError(errorText(data, status), { code: 'TCN_REJECTED', status, retryable: status >= 500, body: data });
  }
  return data;
}

const getCurrentAgent = (config, token) =>
  api(config, token, '/api/v0alpha/p3api/getcurrentagent', {});

const getAgentSkills = (config, token, { huntGroupSid, agentSid }) =>
  api(config, token, '/api/v0alpha/p3api/getagentskills', {
    huntGroupSid: Number(huntGroupSid || 0),
    ...(agentSid ? { agentSid: Number(agentSid) } : {}),
  });

/** Starts the agent's voice session; returns SIP login details (dialUrl works once). */
const createSession = (config, token, { huntGroupSid, skills }) =>
  api(config, token, '/api/v1alpha1/asm/asm/createsession', {
    huntGroupSid: Number(huntGroupSid || 0),
    skills: skills || {},
    subsession_type: 'VOICE',
  });

/** Agent state; with keepAlive it also counts as the session heartbeat. */
const getAgentStatus = (config, token, { sessionSid, keepAlive }) =>
  api(config, token, '/api/v0alpha/acd/agentgetstatus',
    { sessionSid: String(sessionSid), performKeepAlive: Boolean(keepAlive) },
    { timeout: keepAlive ? 7000 : 6000 });

const setReady = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/agentsetready', { sessionSid: String(sessionSid) });

/** Pause taking calls for the active session. */
const pauseAgent = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/agentpause', { sessionSid: String(sessionSid) });

/** Set agent status: READY (agentsetready) or UNAVAILABLE (agentpause). Uses sessionSid. */
const setAgentStatus = (config, token, { sessionSid, agentSid, statusCode }) => {
  const sid = sessionSid || agentSid;
  if (statusCode === 'READY') {
    return setReady(config, token, { sessionSid: sid });
  }
  return pauseAgent(config, token, { sessionSid: sid });
};

const dialManualPrepare = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/dialmanualprepare', { sessionSid: String(sessionSid) });

/** Scrubs the number (DNC list, time zone, validity) and returns the callSid. */
const processManualDial = (config, token, call) =>
  api(config, token, '/api/v0alpha/callqueue/processmanualdialcall', {
    call: {
      agentSid: Number(call.agentSid),
      callerId: String(call.callerId),
      clientSid: String(call.clientSid),
      doRecord: 'true',
      phoneNumber: String(call.phoneNumber),
      callerIdCountryCode: String(call.countryCode),
      countryCode: String(call.countryCode),
      countrySid: String(call.countrySid),
      callerIdCountrySid: String(call.countrySid),
      doDnclScrub: 'true',
      doCellPhoneScrub: 'false',
      callDataType: 'manual',
    },
  });

/** Places the scrubbed call. Numbers are integers and booleans real booleans here. */
const manualDialStart = (config, token, call) =>
  api(config, token, '/api/v0alpha/p3api/manualdialstart', {
    agentSessionSid: Number(call.sessionSid),
    huntGroupSid: Number(call.huntGroupSid),
    simpleCallData: {
      callSid: Number(call.callSid),
      agentSid: Number(call.agentSid),
      taskGroupSid: Number(call.taskGroupSid || 0),
      callerId: String(call.callerId),
      clientSid: Number(call.clientSid),
      doRecord: true,
      phoneNumber: String(call.phoneNumber),
      callerIdCountryCode: String(call.countryCode),
      countryCode: String(call.countryCode),
      callDataType: 'manual',
      callerIdCountrySid: Number(call.countrySid),
      countrySid: Number(call.countrySid),
    },
  });

const getAllAgentsStatus = (config, token) =>
  api(config, token, '/api/v0alpha/acd/acdgetallagentsstatuses', {});

const holdCall = (config, token, { sessionSid, holdType = 'SIMPLE' }) =>
  api(config, token, '/api/v0alpha/acd/agentputcallonhold', { sessionSid: String(sessionSid), holdType: String(holdType).toUpperCase() });

const resumeCall = (config, token, { sessionSid, callId, callType = 'MANUAL' }) => {
  if (callId) {
    return api(config, token, '/api/v0alpha/acd/agentgetspecificcallfromhold', {
      sessionSid: String(sessionSid),
      callId: String(callId),
      callType: String(callType).toUpperCase(),
    });
  }
  return api(config, token, '/api/v0alpha/acd/agentgetcallfromhold', { sessionSid: String(sessionSid) });
};

const muteAgent = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/agentmute', { sessionSid: String(sessionSid) });

const unmuteAgent = (config, token, { sessionSid, memberIdentifier }) =>
  api(config, token, '/api/v0alpha/acd/agentunmute', {
    sessionSid: String(sessionSid),
    ...(memberIdentifier ? { memberIdentifier: String(memberIdentifier) } : {}),
  });

/** Keypad tone: 0-9 as is, * = 10, # = 11. sessionSid goes in the query string. */
const playDtmf = (config, token, { sessionSid, digit }) =>
  api(config, token, '/api/v0alpha/acd/playdtmf', { dtmfDigits: [digit] }, { query: { sessionSid } });

/** Both documented body shapes are sent: callSid (guide) and reason (Cleartouch PDF). */
const disconnectCall = (config, token, { sessionSid, callSid }) =>
  api(config, token, '/api/v0alpha/acd/agentdisconnect', {
    sessionSid: String(sessionSid),
    ...(callSid ? { callSid: String(callSid) } : {}),
    reason: 'endcall',
  }, { timeout: 6000 });

// ── Incoming calls ───────────────────────────────────────────────────────────

const approveCall = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/agentpbxapprovecall', { sessionSid: String(sessionSid) });

const rejectCall = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/agentpbxrejectcall', { sessionSid: String(sessionSid) });

/** -> callSid, taskSid, callType (sometimes the caller number). */
const getConnectedParty = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/agentgetconnectedparty', { sessionSid: String(sessionSid) });

/** Caller details. call_type must match agentgetconnectedparty's callType, or TCN answers 404. */
const getClientInfoData = (config, token, { callSid, callType, taskSid }) =>
  api(config, token, '/api/v0alpha/p3api/getclientinfodata', {
    call_sid: Number(callSid),
    call_type: callType,
    task_sid: Number(taskSid || 0),
  });

const getCallDetail = (config, token, { sessionSid }) =>
  api(config, token, '/api/v0alpha/acd/agentgetcalldetail', { sessionSid: String(sessionSid) });

// ── Warm transfer & conference ───────────────────────────────────────────────

const TRANSFER_PATHS = {
  agent: { start: 'transferwarmtoagentstart', approve: 'transferwarmtoagentapprove', cancel: 'transferwarmtoagentcancel' },
  number: { start: 'transferwarmtooutboundstart', approve: 'transferwarmtooutboundapprove', cancel: 'transferwarmtooutboundcancel' },
};

/** type agent: { destinationAgentId }; type number: { callerId, destination } (both E.164). */
const startTransfer = (config, token, type, body) =>
  api(config, token, `/api/v0alpha/acd/${TRANSFER_PATHS[type].start}`, { ...body, callerHold: true });

const approveTransfer = (config, token, type, body = {}) =>
  api(config, token, `/api/v0alpha/acd/${TRANSFER_PATHS[type].approve}`, body);

const cancelTransfer = (config, token, type, { sessionSid }) =>
  api(config, token, `/api/v0alpha/acd/${TRANSFER_PATHS[type].cancel}`, { sessionSid: String(sessionSid) });

/** The two names really are spelt differently in TCN's API. */
const setTransferMemberMuted = (config, token, { sessionSid, memberIdentifier, mute }) =>
  api(config, token, `/api/v0alpha/acd/${mute ? 'mutetransferpartymember' : 'unmutetransfermember'}`, {
    sessionSid: String(sessionSid),
    session_sid: String(sessionSid),
    memberIdentifier: String(memberIdentifier),
    member_identifier: String(memberIdentifier),
  });

// ── Auto dialer (TCN back office "Lead Drip") ────────────────────────────────

/**
 * Builds the text file Lead Drip expects: key=value lines, then
 * ____DATA-START____, then CSV whose columns match the import template.
 */
function leadDripFile(token, fields, columns, rows = []) {
  const esc = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
  return [
    `login.accessToken=${token}`,
    ...Object.entries(fields).map(([key, value]) => `file.1.${key}=${value}`),
    '____DATA-START____',
    columns.join(','),
    ...rows.map((row) => row.map(esc).join(',')),
  ].join('\n') + '\n';
}

/** Multipart upload of one text file; returns the first number in the plain-text answer. */
async function leadDripPost(url, partName, text, timeout) {
  const form = new FormData();
  form.append(partName, new Blob([text], { type: 'text/plain' }), 'leads.txt');
  const { status, data } = await request(url, { body: form, timeout });
  const raw = typeof data?.raw === 'string' ? data.raw : JSON.stringify(data);
  if (status !== 200 || /invalid login/i.test(raw)) {
    throw new TcnError(raw.slice(0, 200) || `HTTP ${status}`, {
      code: /invalid login/i.test(raw) ? 'TCN_DIALER_AUTH' : 'TCN_DIALER_FAILED', status,
    });
  }
  return raw.match(/(\d+)/)?.[1] || null;
}

/** Creates a Lead Drip campaign; returns its task_sid. */
function createDialerCampaign(config, token, { description, country, importTemplate, scheduleTemplate, columns }) {
  const text = leadDripFile(token, {
    description,
    country,
    import_template_number: importTemplate,
    schedule_template_number: scheduleTemplate,
  }, columns);
  return leadDripPost(`${config.backoffice_url.replace(/\/$/, '')}/NewLeadDripCampaign`, 'Campaign Creation', text, 30000);
}

/** Adds leads (rows matching `columns`) to a campaign; returns how many TCN accepted. */
function addDialerLeads(config, token, { description, country, importTemplate, taskSid, columns, rows }) {
  const text = leadDripFile(token, {
    description,
    country,
    import_template_number: importTemplate,
    task_sid: taskSid,
  }, columns, rows);
  return leadDripPost(`${config.backoffice_url.replace(/\/$/, '')}/LeadDripDrop`, 'Lead Import', text, 60000);
}

// ── Recordings ───────────────────────────────────────────────────────────────

/** Downloads a recording. TCN serves WAV or MP3 with no file extension in the URL. */
async function downloadRecording(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.status !== 200) throw new TcnError(`Recording download failed: HTTP ${response.status}`, { code: 'TCN_RECORDING_FAILED', status: response.status, retryable: true });
    return { buffer: Buffer.from(await response.arrayBuffer()), contentType: String(response.headers.get('content-type') || '').toLowerCase() };
  } catch (err) {
    if (err instanceof TcnError) throw err;
    throw new TcnError(`Could not download the recording: ${err.message}`, { code: 'TCN_RECORDING_FAILED', retryable: true });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  TcnError,
  approveCall,
  rejectCall,
  getConnectedParty,
  getClientInfoData,
  getCallDetail,
  startTransfer,
  approveTransfer,
  cancelTransfer,
  setTransferMemberMuted,
  leadDripFile,
  createDialerCampaign,
  addDialerLeads,
  downloadRecording,
  buildAuthorizeUrl,
  exchangeCode,
  refreshAccessToken,
  getCurrentAgent,
  getAgentSkills,
  createSession,
  getAgentStatus,
  setReady,
  pauseAgent,
  setAgentStatus,
  dialManualPrepare,
  processManualDial,
  manualDialStart,
  holdCall,
  resumeCall,
  muteAgent,
  unmuteAgent,
  getAllAgentsStatus,
  playDtmf,
  disconnectCall,
};
