/**
 * src/modules/calling/calling.service.js
 *
 * Calling business rules (TCN).
 *   - Super Admin: one TCN account per company + its caller lines.
 *   - Client Admin: turns Calling on/off, sees who has connected.
 *   - Callers (Activities -> Calls "create"): connect their own TCN agent login
 *     once, go online, call leads. Audio runs browser <-> TCN (WebRTC); this
 *     service only performs the agent's actions with the agent's token, which
 *     never leaves the server.
 */

const crypto = require('crypto');
const dns = require('dns').promises;
const fs = require('fs').promises;
const path = require('path');
const ApiError = require('../../common/errors/ApiError');
const secretBox = require('../../common/utils/secretBox');
const callingRepository = require('./calling.repository');
const tcn = require('./tcn.client');
const { resolveById } = require('../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../infrastructure/tenant/TenantConnectionManager');

const CALLING_FEATURE = 'comm_calling';
const PROVIDER_FEATURE = 'comm_calling_tcn';

const DEFAULTS = {
  authUrl: 'https://auth.tcn.com/auth',
  tokenUrl: 'https://auth.tcn.com/token',
  apiBaseUrl: 'https://api.bom.tcn.com',
  sipDomain: 'sg-webphone.tcnp3.com',
};

const STATUS_MESSAGES = {
  not_set_up: 'Calling has not been set up for your company yet. Please contact your service provider.',
  draft: 'Calling setup is not complete yet. Please contact your service provider.',
  suspended: 'Calling has been paused by your service provider.',
  ready: 'Calling is ready but not turned on yet.',
};

const TERMINAL_STATUSES = new Set(['completed', 'no_answer', 'failed', 'canceled', 'missed', 'rejected']);

// ── Shared helpers ───────────────────────────────────────────────────────────

function encrypt(value) {
  try {
    return secretBox.encrypt(String(value));
  } catch (err) {
    throw new ApiError(503, 'CALLING_ENCRYPTION_UNAVAILABLE', 'Secure storage is not set up on the server. Please contact support.');
  }
}

function decrypt(value) {
  const plain = value ? secretBox.decrypt(value) : null;
  if (!plain) throw new ApiError(503, 'CALLING_SECRET_UNREADABLE', 'Saved phone details could not be read. Please enter them again.');
  return plain;
}

/** The OAuth callback TCN redirects to. Must be registered with TCN exactly. */
/** This app's own sign-in callback. */
function appCallbackUrl() {
  return `${(process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '')}/api/integrations/calling/tcn/callback`;
}

/**
 * The return address registered with TCN for this company: set on the Super
 * Admin page, else TCN_REDIRECT_URI, else this app's callback. TCN refuses local
 * addresses (localhost / 127.0.0.1). It may be an Insight CRM relay, which
 * forwards to appCallbackUrl() taken from `state`.
 */
function redirectUri(config = null) {
  return config?.redirect_uri || process.env.TCN_REDIRECT_URI || appCallbackUrl();
}

function publicApiBase() {
  return (process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
}

/** Addresses to configure on TCN for call results and call-back routing. */
function webhookUrls() {
  return {
    callResult: `${publicApiBase()}/api/integrations/calling/tcn/webhook`,
    callbackRoute: `${publicApiBase()}/api/integrations/calling/tcn/route`,
  };
}

/** Outside transfer needs E.164, or TCN shows the caller ID as a US number. */
function toE164(raw, countryCode = '91') {
  const text = String(raw || '').trim();
  const digits = text.replace(/\D/g, '');
  if (!digits) return null;
  if (text.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+${countryCode}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+${countryCode}${digits.slice(1)}`;
  return digits.startsWith(countryCode) ? `+${digits}` : null;
}

/** TCN wants the 10 local digits; the country goes in a separate field. */
function toLocalNumber(raw, countryCode = '91') {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10 + countryCode.length && digits.startsWith(countryCode)) digits = digits.slice(countryCode.length);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.length === 10 ? digits : null;
}

/** Maps TCN failures to messages a non-technical user can act on. */
function toApiError(err) {
  if (!(err instanceof tcn.TcnError)) return err;
  switch (err.code) {
    case 'TCN_AUTH_REJECTED':
      return ApiError.conflict('Your phone line sign-in has expired. Please reconnect it from My Profile.', 'CALLING_RECONNECT_REQUIRED');
    case 'TCN_TIMEOUT':
    case 'TCN_UNREACHABLE':
      return new ApiError(503, 'CALLING_SERVICE_UNAVAILABLE', 'The phone service is not responding right now. Please try again in a moment.');
    default:
      return new ApiError(502, 'CALLING_PROVIDER_REJECTED', `The phone service could not complete this: ${err.message}`);
  }
}

async function isEntitled(tenantId) {
  const enabled = await callingRepository.findEnabledFeatureCodes(tenantId, [CALLING_FEATURE, PROVIDER_FEATURE]);
  return enabled.has(CALLING_FEATURE) && enabled.has(PROVIDER_FEATURE);
}

async function requireTenant(tenantId) {
  const tenant = await callingRepository.findTenant(tenantId);
  if (!tenant) throw ApiError.notFound('Company not found.', 'TENANT_NOT_FOUND');
  return tenant;
}

function toConfigView(config) {
  if (!config) return null;
  return {
    clientId: config.client_id,
    hasClientSecret: Boolean(config.client_secret_encrypted),
    authUrl: config.auth_url,
    tokenUrl: config.token_url,
    apiBaseUrl: config.api_base_url,
    sipDomain: config.sip_domain,
    audience: config.audience,
    redirectUri: config.redirect_uri || '',
    defaultCountryCode: config.default_country_code,
    countrySid: config.country_sid,
    status: config.status,
    activatedAt: config.activated_at,
    updatedAt: config.updated_at,
  };
}

function toLineView(line) {
  return {
    lineId: line.line_id,
    name: line.name,
    callerId: line.caller_id,
    clientSid: line.client_sid,
    hasWebhookSecret: Boolean(line.webhook_secret_encrypted),
    isDefault: line.is_default,
    isActive: line.is_active,
  };
}

/** Names of connected callers (they live in the company database). */
async function describeAgents(tenantId, connections, pool = null) {
  if (!connections.length) return [];
  let names = new Map();
  try {
    const tenantPool = pool || getTenantPool(tenantId, await resolveById(tenantId));
    names = await callingRepository.findUserNames(tenantPool, [...new Set(connections.map((c) => c.user_id))]);
  } catch (err) {
    console.warn('[calling] Could not load caller names:', err.message);
  }
  return connections.map((c) => ({
    userId: c.user_id,
    name: names.get(c.user_id)?.user_name || 'Team member',
    email: names.get(c.user_id)?.email || null,
    lineId: c.line_id,
    agentSid: c.agent_sid,
    needsReconnect: Boolean(c.last_error),
    connectedAt: c.connected_at,
  }));
}

/** draft until account + an active line exist; active/suspended are kept. */
async function refreshSetupStatus(tenantId) {
  const config = await callingRepository.findConfig(tenantId);
  if (!config || ['active', 'suspended'].includes(config.status)) return config;
  const lines = await callingRepository.listLines(tenantId, { activeOnly: true });
  const status = lines.length ? 'ready' : 'draft';
  return status === config.status ? config : callingRepository.updateConfigStatus(tenantId, { status });
}

// ── Super Admin setup ────────────────────────────────────────────────────────

async function listTenants() {
  const rows = await callingRepository.listTenants();
  return rows.map((row) => ({
    tenantId: row.tenant_id,
    tenantName: row.tenant_name,
    companyCode: row.company_code,
    tenantStatus: row.tenant_status,
    callingEnabled: row.calling_enabled,
    status: !row.calling_enabled ? 'not_enabled' : row.status || 'not_set_up',
    lineCount: row.line_count,
    agentCount: row.agent_count,
    updatedAt: row.updated_at,
  }));
}

async function getTenantSetup(tenantId) {
  const tenant = await requireTenant(tenantId);
  const [config, lines, connections, entitled] = await Promise.all([
    callingRepository.findConfig(tenantId),
    callingRepository.listLines(tenantId),
    callingRepository.listAgentConnections(tenantId),
    isEntitled(tenantId),
  ]);
  const dialer = config ? await callingRepository.findDialerSettings(tenantId) : null;
  return {
    tenant: { tenantId: tenant.tenant_id, tenantName: tenant.tenant_name, companyCode: tenant.company_code },
    callingEnabled: entitled,
    config: toConfigView(config),
    lines: lines.map(toLineView),
    agents: await describeAgents(tenantId, connections),
    redirectUri: redirectUri(config),
    appCallbackUrl: appCallbackUrl(),
    webhookUrls: webhookUrls(),
    dialer: dialer && {
      hasToken: Boolean(dialer.lead_drip_token_encrypted),
      backofficeUrl: dialer.backoffice_url,
      importTemplate: dialer.import_template_number || '',
      scheduleTemplate: dialer.schedule_template_number || '',
      country: dialer.lead_drip_country || '',
      columns: dialer.lead_drip_columns,
    },
    defaults: DEFAULTS,
  };
}

async function saveConfig(tenantId, input, platformUserId) {
  await requireTenant(tenantId);
  if (!(await isEntitled(tenantId))) {
    throw ApiError.forbidden('Calling is not turned on for this company. Enable Calling and TCN in Module Assignment first.', 'CALLING_NOT_ENABLED');
  }
  const existing = await callingRepository.findConfig(tenantId);
  const clientSecretEncrypted = input.clientSecret ? encrypt(input.clientSecret) : existing?.client_secret_encrypted;
  if (!clientSecretEncrypted) throw ApiError.badRequest('Please enter the Client Secret.', 'CALLING_SECRET_REQUIRED');

  await callingRepository.upsertConfig(tenantId, {
    clientId: input.clientId,
    clientSecretEncrypted,
    authUrl: input.authUrl || DEFAULTS.authUrl,
    tokenUrl: input.tokenUrl || DEFAULTS.tokenUrl,
    apiBaseUrl: input.apiBaseUrl || DEFAULTS.apiBaseUrl,
    sipDomain: input.sipDomain || DEFAULTS.sipDomain,
    audience: input.audience,
    redirectUri: input.redirectUri,
    defaultCountryCode: input.defaultCountryCode,
    countrySid: input.countrySid,
    status: existing?.status || 'draft',
    updatedBy: platformUserId,
  });
  return toConfigView(await refreshSetupStatus(tenantId));
}

async function setPaused(tenantId, paused) {
  const config = await callingRepository.findConfig(tenantId);
  if (!config) throw ApiError.conflict('Calling has not been set up for this company yet.', 'CALLING_NOT_SET_UP');
  if (!paused && config.status !== 'suspended') return toConfigView(config);
  const status = paused ? 'suspended' : config.activated_at ? 'active' : 'ready';
  await callingRepository.updateConfigStatus(tenantId, { status });
  return toConfigView(await refreshSetupStatus(tenantId));
}

async function removeConfig(tenantId) {
  await callingRepository.removeConfig(tenantId);
  return { removed: true };
}

async function addLine(tenantId, input) {
  await requireTenant(tenantId);
  if (!(await callingRepository.findConfig(tenantId))) {
    throw ApiError.conflict('Save the phone account first, then add caller lines.', 'CALLING_NOT_SET_UP');
  }
  const existingLines = await callingRepository.listLines(tenantId);
  const line = await callingRepository.createLine(tenantId, {
    name: input.name,
    callerId: input.callerId,
    clientSid: input.clientSid,
    webhookSecretEncrypted: input.webhookSecret ? encrypt(input.webhookSecret) : null,
    isDefault: input.isDefault || existingLines.length === 0,
  });
  if (line.is_default) await callingRepository.clearDefaultLine(tenantId, line.line_id);
  await refreshSetupStatus(tenantId);
  return toLineView(line);
}

async function updateLine(tenantId, lineId, changes) {
  const updated = await callingRepository.updateLine(tenantId, lineId, {
    name: changes.name,
    callerId: changes.callerId,
    clientSid: changes.clientSid,
    webhookSecretEncrypted: changes.webhookSecret ? encrypt(changes.webhookSecret) : undefined,
    isDefault: changes.isDefault,
    isActive: changes.isActive,
  });
  if (!updated) throw ApiError.notFound('Caller line not found.', 'CALLING_LINE_NOT_FOUND');
  if (changes.isDefault) await callingRepository.clearDefaultLine(tenantId, lineId);
  await refreshSetupStatus(tenantId);
  return toLineView(updated);
}

async function removeLine(tenantId, lineId) {
  const removed = await callingRepository.removeLine(tenantId, lineId);
  if (!removed) throw ApiError.notFound('Caller line not found.', 'CALLING_LINE_NOT_FOUND');
  await refreshSetupStatus(tenantId);
  return { removed: true };
}

// ── Workspace: status, turn on/off, team ─────────────────────────────────────

/** Activities -> Calls access: view = history, create = make calls. Client Admin has both. */
async function getUserAccess(pool, auth) {
  if (auth.panel === 'client_admin') return { view: true, call: true };
  const actions = await callingRepository.findUserCallActions(pool, auth.userId);
  return { view: actions.has('view') || actions.has('create'), call: actions.has('create') };
}

/**
 * Company Calling status; with `user` ({ pool, auth }) it also includes that
 * user's access and their connected lines.
 */
async function getStatus(tenantId, user = null) {
  if (!(await isEntitled(tenantId))) {
    return { enabled: false, status: 'not_enabled', canCall: false, access: { view: false, call: false }, lines: [] };
  }
  const [config, lines, connections, access, extensions] = await Promise.all([
    callingRepository.findConfig(tenantId),
    callingRepository.listLines(tenantId, { activeOnly: true }),
    user ? callingRepository.listAgentConnections(tenantId, { userId: user.auth.userId }) : callingRepository.listAgentConnections(tenantId),
    user ? getUserAccess(user.pool, user.auth) : { view: true, call: true },
    user ? callingRepository.findUserExtensions(tenantId, user.auth.userId) : new Map(),
  ]);
  const callsToday = user && access.call ? await callingRepository.countCallsToday(user.pool, user.auth.userId).catch(() => 0) : undefined;
  const status = config?.status || 'not_set_up';
  const mine = new Map(connections.map((c) => [c.line_id, c]));
  const lineViews = lines.map((line) => ({
    lineId: line.line_id,
    name: line.name,
    callerId: line.caller_id,
    isDefault: line.is_default,
    connected: user ? mine.has(line.line_id) : undefined,
    needsReconnect: user ? Boolean(mine.get(line.line_id)?.last_error) : undefined,
    extension: user ? extensions.get(line.line_id) || '' : undefined,
  }));
  const connectedCount = user ? lineViews.filter((l) => l.connected && !l.needsReconnect).length : 0;

  let message = STATUS_MESSAGES[status] || null;
  if (status === 'active') {
    if (!access.call) message = 'You do not have access to make calls. Please ask your admin.';
    else if (user && !connectedCount) message = 'Connect your phone line from My Profile to start calling.';
    else message = null;
  }
  return {
    enabled: true,
    status,
    access,
    lines: lineViews,
    agentCount: user ? undefined : new Set(connections.map((c) => c.user_id)).size,
    callsToday,
    canConnect: ['ready', 'active'].includes(status) && access.call && lines.length > 0,
    canCall: status === 'active' && access.call && connectedCount > 0,
    canActivate: status === 'ready',
    message,
  };
}

/** Card for Settings → Integrations; null when Calling is not enabled. */
async function getIntegrationCard(tenantId) {
  const status = await getStatus(tenantId);
  if (!status.enabled) return null;
  return {
    code: CALLING_FEATURE,
    key: 'calling',
    name: 'Calling',
    kind: 'managed',
    enabled: true,
    supported: true,
    configured: ['ready', 'active'].includes(status.status),
    connected: status.status === 'active',
    ...status,
  };
}

async function activate(tenantId, userId) {
  const config = await callingRepository.findConfig(tenantId);
  if (!config || !['ready', 'active'].includes(config.status)) {
    throw ApiError.conflict(STATUS_MESSAGES[config?.status || 'not_set_up'], 'CALLING_NOT_AVAILABLE');
  }
  await callingRepository.updateConfigStatus(tenantId, { status: 'active', activatedBy: userId });
  return getStatus(tenantId);
}

async function deactivate(tenantId) {
  const config = await callingRepository.findConfig(tenantId);
  if (!config || config.status !== 'active') throw ApiError.conflict('Calling is not on.', 'CALLING_NOT_ACTIVE');
  await callingRepository.updateConfigStatus(tenantId, { status: 'ready' });
  return getStatus(tenantId);
}

async function listTeam(tenantId, pool) {
  const [connections, lines] = await Promise.all([
    callingRepository.listAgentConnections(tenantId),
    callingRepository.listLines(tenantId),
  ]);
  const lineNames = new Map(lines.map((l) => [l.line_id, l.name]));
  const agents = await describeAgents(tenantId, connections, pool);
  return agents.map((a) => ({ ...a, lineName: lineNames.get(a.lineId) || 'Removed line' }));
}

// ── Connect a caller's own TCN login (OAuth) ─────────────────────────────────

/** Only return to an address that belongs to this company (or local dev). */
async function safeReturnOrigin(tenantId, requestedOrigin) {
  try {
    const origin = new URL(requestedOrigin);
    if (!['http:', 'https:'].includes(origin.protocol)) return null;
    const [domains, tenant] = await Promise.all([
      callingRepository.findActiveTenantDomains(tenantId),
      callingRepository.findTenant(tenantId),
    ]);
    const hosts = new Set(domains);
    if (tenant?.tenant_slug) hosts.add(`${tenant.tenant_slug.toLowerCase()}.localhost`);
    const configured = process.env.FRONTEND_APP_URL || process.env.FRONTEND_URL;
    if (configured) hosts.add(new URL(configured).hostname.toLowerCase());
    return hosts.has(origin.hostname.toLowerCase()) ? origin.origin : null;
  } catch (_) {
    return null;
  }
}

async function startConnect(tenantId, auth, lineId, requestedOrigin) {
  const [config, line] = await Promise.all([
    callingRepository.findConfig(tenantId),
    callingRepository.findLine(tenantId, lineId),
  ]);
  if (!config || !['ready', 'active'].includes(config.status)) {
    throw ApiError.conflict(STATUS_MESSAGES[config?.status || 'not_set_up'], 'CALLING_NOT_AVAILABLE');
  }
  if (!line || !line.is_active) throw ApiError.notFound('Phone line not found.', 'CALLING_LINE_NOT_FOUND');

  const csrf = crypto.randomBytes(24).toString('hex');
  await callingRepository.saveOAuthState({
    stateHash: crypto.createHash('sha256').update(csrf).digest('hex'),
    tenantId,
    userId: auth.userId,
    lineId,
    returnOrigin: await safeReturnOrigin(tenantId, requestedOrigin),
  });
  // "{csrf}|{base64(our callback)}": the relay reads where to forward the code from here.
  const state = `${csrf}|${Buffer.from(appCallbackUrl()).toString('base64')}`;
  return {
    authorizationUrl: tcn.buildAuthorizeUrl(config, { clientId: config.client_id, redirectUri: redirectUri(config), state }),
  };
}

async function profileUrl(tenantId, returnOrigin, params) {
  let base = returnOrigin;
  if (!base) {
    const domains = tenantId ? await callingRepository.findActiveTenantDomains(tenantId).catch(() => []) : [];
    const frontend = new URL(process.env.FRONTEND_APP_URL || 'http://localhost:5173');
    if (domains[0]) frontend.hostname = domains[0];
    base = frontend.origin;
  }
  const url = new URL('/module/profile', base);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

/** Handles TCN's redirect. Always resolves to a URL to send the browser to. */
async function finishConnect({ code, state, error }) {
  const csrf = String(state || '').split('|')[0];
  const ctx = csrf ? await callingRepository.consumeOAuthState(crypto.createHash('sha256').update(csrf).digest('hex')) : null;
  if (!ctx) return profileUrl(null, null, { calling: 'error', message: 'The sign-in link expired. Please try again.' });
  if (error || !code) return profileUrl(ctx.tenant_id, ctx.return_origin, { calling: 'error', message: 'Phone line sign-in was cancelled.' });

  try {
    const config = await callingRepository.findConfig(ctx.tenant_id);
    if (!config) throw ApiError.conflict('Calling is not set up.', 'CALLING_NOT_SET_UP');
    const tokens = await tcn.exchangeCode(config, {
      clientId: config.client_id,
      clientSecret: decrypt(config.client_secret_encrypted),
      code,
      redirectUri: redirectUri(config),
    });
    if (!tokens.refreshToken) throw new ApiError(400, 'CALLING_NO_REFRESH_TOKEN', 'TCN did not allow staying signed in.');

    const agent = await tcn.getCurrentAgent(config, tokens.accessToken);
    const agentSid = agent?.agentSid ?? agent?.agent_id ?? agent?.agentId ?? null;
    if (!agentSid) throw new ApiError(400, 'CALLING_NOT_AN_AGENT', 'This TCN login is not an agent.');
    const skills = await tcn.getAgentSkills(config, tokens.accessToken, { huntGroupSid: 0, agentSid }).catch(() => null);

    await callingRepository.upsertAgentConnection(ctx.tenant_id, {
      userId: ctx.user_id,
      lineId: ctx.line_id,
      agentSid: String(agentSid),
      huntGroupSid: skills?.huntGroupSid ?? skills?.hunt_group_id ?? null,
      accessTokenEncrypted: encrypt(tokens.accessToken),
      refreshTokenEncrypted: encrypt(tokens.refreshToken),
      expiresIn: tokens.expiresIn,
    });
    return profileUrl(ctx.tenant_id, ctx.return_origin, { calling: 'connected' });
  } catch (err) {
    console.error('[calling] Connect failed:', err.message);
    const friendly = err instanceof ApiError ? err.message : 'Your phone line could not be connected. Please try again.';
    return profileUrl(ctx.tenant_id, ctx.return_origin, { calling: 'error', message: friendly });
  }
}

async function disconnect(tenantId, userId, lineId) {
  await callingRepository.removeAgentConnection(tenantId, userId, lineId);
  const session = await callingRepository.findAgentSession(tenantId, userId);
  if (session?.line_id === lineId) await callingRepository.removeAgentSession(tenantId, userId);
  return { disconnected: true };
}

// ── Agent token & TCN calls on the caller's behalf ───────────────────────────

async function agentContext(tenantId, userId, lineId) {
  const [config, line, connection] = await Promise.all([
    callingRepository.findConfig(tenantId),
    callingRepository.findLine(tenantId, lineId),
    callingRepository.findAgentConnection(tenantId, userId, lineId),
  ]);
  if (!config || config.status !== 'active') {
    throw ApiError.conflict(STATUS_MESSAGES[config?.status || 'not_set_up'] || 'Calling is not on.', 'CALLING_NOT_AVAILABLE');
  }
  if (!line || !line.is_active) throw ApiError.notFound('Phone line not found.', 'CALLING_LINE_NOT_FOUND');
  if (!connection) throw ApiError.conflict('Connect your phone line from My Profile first.', 'CALLING_NOT_CONNECTED');
  return { config, line, connection };
}

async function accessToken(ctx, { force = false } = {}) {
  const { config, connection } = ctx;
  const valid = connection.access_token_encrypted && new Date(connection.token_expires_at).getTime() > Date.now() + 60_000;
  if (valid && !force) return decrypt(connection.access_token_encrypted);
  try {
    const tokens = await tcn.refreshAccessToken(config, {
      clientId: config.client_id,
      clientSecret: decrypt(config.client_secret_encrypted),
      refreshToken: decrypt(connection.refresh_token_encrypted),
    });
    await callingRepository.updateAgentTokens(connection.connection_id, {
      accessTokenEncrypted: encrypt(tokens.accessToken),
      refreshTokenEncrypted: tokens.refreshToken ? encrypt(tokens.refreshToken) : null,
      expiresIn: tokens.expiresIn,
    });
    connection.access_token_encrypted = encrypt(tokens.accessToken);
    connection.token_expires_at = new Date(Date.now() + tokens.expiresIn * 1000);
    return tokens.accessToken;
  } catch (err) {
    if (err instanceof tcn.TcnError && err.code === 'TCN_AUTH_REJECTED') {
      await callingRepository.setAgentError(connection.connection_id, err.message);
    }
    throw toApiError(err);
  }
}

/** Runs a TCN call with the caller's token; refreshes once when TCN says it expired. */
async function withTcn(ctx, fn) {
  try {
    return await fn(ctx.config, await accessToken(ctx));
  } catch (err) {
    if (err instanceof tcn.TcnError && err.code === 'TCN_TOKEN_EXPIRED') {
      try {
        return await fn(ctx.config, await accessToken(ctx, { force: true }));
      } catch (retryErr) {
        throw toApiError(retryErr);
      }
    }
    throw toApiError(err);
  }
}

/** Context of the line the caller is online on (server-trusted). */
async function sessionContext(tenantId, userId) {
  const session = await callingRepository.findAgentSession(tenantId, userId);
  if (!session) throw ApiError.conflict('You are not online. Select "Go online" first.', 'CALLING_NOT_ONLINE');
  return { ...(await agentContext(tenantId, userId, session.line_id)), session };
}

// ── Softphone: online, status, ready/pause ───────────────────────────────────

/** Starts a TCN voice session and returns the one-time SIP login for the browser. */
async function goOnline(tenantId, userId, lineId) {
  const ctx = await agentContext(tenantId, userId, lineId);
  const { connection, config, line } = ctx;

  const skillsResult = await withTcn(ctx, (cfg, token) =>
    tcn.getAgentSkills(cfg, token, { huntGroupSid: connection.hunt_group_sid, agentSid: connection.agent_sid }));
  const huntGroupSid = connection.hunt_group_sid || skillsResult?.huntGroupSid || skillsResult?.hunt_group_id || 0;
  if (!connection.hunt_group_sid && huntGroupSid) {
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

async function getAgentStatus(tenantId, userId, { sessionSid, keepAlive }) {
  const ctx = await sessionContext(tenantId, userId);
  const sid = sessionSid || ctx.session.voice_session_sid;
  const raw = await withTcn(ctx, (cfg, token) => tcn.getAgentStatus(cfg, token, { sessionSid: sid, keepAlive }));
  const current = String(raw?.currentSessionId ?? '');
  return {
    statusDesc: String(raw?.statusDesc || '').toUpperCase(),
    currentSessionId: current && current !== '0' ? current : null,
    keepAliveSucceeded: raw?.keepAliveSucceeded === true,
    paused: raw?.paused === true,
  };
}

async function setReady(tenantId, userId, { sessionSid }) {
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.setReady(cfg, token, { sessionSid: sessionSid || ctx.session.voice_session_sid }));
  return { ok: true };
}

/** Pause (UNAVAILABLE) or resume (READY) taking calls. */
async function setAvailability(tenantId, userId, { available }) {
  const ctx = await sessionContext(tenantId, userId);
  const statusCode = available ? 'READY' : 'UNAVAILABLE';
  await withTcn(ctx, (cfg, token) => tcn.setAgentStatus(cfg, token, { agentSid: ctx.connection.agent_sid, statusCode }));
  return { available };
}

async function goOffline(tenantId, userId) {
  await callingRepository.removeAgentSession(tenantId, userId);
  return { online: false };
}

// ── Calls ────────────────────────────────────────────────────────────────────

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
  const logFailure = (reason) => callingRepository.insertCall(pool, {
    userId, leadId, phoneNumber, provider: 'tcn', lineId: line.line_id, status: 'failed', endReason: reason, ended: true,
  });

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
    await logFailure(reason);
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
  return { call, callSid: String(scrubbed.callSid), sessionSid: sid, leadName: lead.name };
}

async function hold(tenantId, userId, { sessionSid }) {
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.holdCall(cfg, token, { sessionSid }));
  return { onHold: true };
}

async function resume(tenantId, userId, { sessionSid }) {
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid }));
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
async function updateCallResult(pool, userId, callId, { status, outcome }) {
  const call = await callingRepository.findCall(pool, callId, userId);
  if (!call) throw ApiError.notFound('Call not found.', 'CALL_NOT_FOUND');

  if (!status || TERMINAL_STATUSES.has(call.call_status)) {
    return callingRepository.updateCall(pool, callId, { outcome });
  }
  if (status === 'answered') {
    return callingRepository.updateCall(pool, callId, { status, answeredAt: call.answered_at || new Date(), outcome });
  }

  const endedAt = new Date();
  const answeredAt = call.answered_at ? new Date(call.answered_at) : null;
  const finalStatus = status === 'completed' && !answeredAt ? 'no_answer' : status;
  const durationSeconds = answeredAt ? Math.max(0, Math.round((endedAt - answeredAt) / 1000)) : 0;
  return callingRepository.updateCall(pool, callId, {
    status: finalStatus,
    endedAt,
    durationSeconds,
    outcome: outcome || (finalStatus === 'no_answer' ? 'No Answer' : undefined),
  });
}

// ── Incoming & auto dialer calls ─────────────────────────────────────────────

/** Fields TCN uses for the caller's number on an INBOUND call. */
const INBOUND_KEYS = ['callerId', 'ani', 'callerAni', 'callerPhone', 'callerNumber', 'fromNumber', 'from', 'cid', 'caller'];
const IGNORED_LABELS = /^(incoming|unknown|anonymous|private|restricted)$/i;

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

/** An incoming ring (SIP or PBX popup) or an auto dialer connect: logged straight away. */
async function registerIncoming(tenantId, pool, userId, { source, phone }) {
  const ctx = await sessionContext(tenantId, userId);
  const lead = phone ? await callingRepository.findLeadByPhone(pool, phone) : null;
  const connected = source === 'dialer';
  return callingRepository.insertCall(pool, {
    userId,
    leadId: lead?.lead_id,
    phoneNumber: phone ? String(phone).replace(/[^\d+]/g, '') : null,
    direction: 'inbound',
    provider: 'tcn',
    lineId: ctx.line.line_id,
    status: connected ? 'answered' : 'ringing',
    answered: connected,
  });
}

/** Accept is always agentpbxapprovecall, even when the ring came by SIP. */
async function acceptIncoming(tenantId, pool, userId, { sessionSid, callId }) {
  const ctx = await sessionContext(tenantId, userId);
  const approved = await withTcn(ctx, (cfg, token) => tcn.approveCall(cfg, token, { sessionSid }));
  const callSid = approved?.callSid ?? approved?.callId ?? approved?.p3CallSid ?? approved?.taskCallSid ?? null;
  const phone = firstNumber(approved, INBOUND_KEYS);
  if (callId) {
    await callingRepository.updateCall(pool, callId, { status: 'answered', answeredAt: new Date() });
    if (callSid || phone) await callingRepository.setCallParty(pool, callId, { providerCallSid: callSid && String(callSid), phoneNumber: phone });
  }
  return { accepted: true, callSid: callSid && String(callSid) };
}

/** Decline (agent) or missed (caller hung up / nobody answered in time). */
async function declineIncoming(tenantId, pool, userId, { sessionSid, callId, missed }) {
  if (!missed) {
    const ctx = await sessionContext(tenantId, userId);
    await withTcn(ctx, (cfg, token) => tcn.rejectCall(cfg, token, { sessionSid }));
  }
  if (callId) {
    await callingRepository.updateCall(pool, callId, { status: missed ? 'missed' : 'rejected', endedAt: new Date(), durationSeconds: 0 });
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
  // Auto dialer calls are OUTBOUND on TCN's side; link them to the campaign.
  const campaignId = lead && callType === 'OUTBOUND' ? await callingRepository.findRecentCampaignForLead(pool, lead.lead_id) : null;
  if (callId && (phone || callSid)) {
    await callingRepository.setCallParty(pool, callId, {
      leadId: lead?.lead_id, phoneNumber: phone, providerCallSid: callSid && String(callSid), campaignId,
    });
  }
  return { phone, name: lead?.name || null, leadId: lead?.lead_id || null, callSid: callSid && String(callSid), callType };
}

// ── TCN webhooks (server to server) ──────────────────────────────────────────

/**
 * TCN sends the line's webhook secret in one of several places - including a
 * body field literally named "Authorization". Returns the matching line.
 */
async function verifyWebhook(req) {
  let field = req.body?.Authorization ?? req.body?.authorization;
  if (typeof field === 'string' && field.startsWith('Bearer ')) field = field.slice(7);
  const header = req.get('authorization') || '';
  const provided = (header.startsWith('Bearer ') ? header.slice(7) : null)
    ?? req.get('x-tcn-webhook-secret') ?? req.body?.secret ?? field;
  if (!provided) return null;

  const given = Buffer.from(String(provided));
  const lines = await callingRepository.listLinesWithWebhookSecret();
  return lines.find((line) => {
    const plain = line.webhook_secret_encrypted ? secretBox.decrypt(line.webhook_secret_encrypted) : null;
    if (!plain) return false;
    const expected = Buffer.from(plain);
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  }) || null;
}

/** TCN result text or code -> call status. Unknown results count as missed. */
function mapResult(raw, talkSeconds) {
  const codes = { 2100: 'answered linkcall' };
  const text = String(raw ?? '');
  const result = (/^\d+$/.test(text) ? codes[text] || text : text).toLowerCase();
  if (/no.?answer|missed|timeout|unanswered|abandon/.test(result)) return 'missed';
  if (result.includes('reject')) return 'rejected';
  if (result.includes('cancel')) return 'canceled';
  if (/busy|invalid|fail/.test(result)) return 'failed';
  if (result.includes('answer')) return talkSeconds > 0 ? 'completed' : 'answered';
  return 'missed';
}

const pick = (body, keys) => keys.map((k) => body?.[k]).find((v) => v !== undefined && v !== null && v !== '');

async function companyPool(tenantId) {
  return getTenantPool(tenantId, await resolveById(tenantId));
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
  const status = mapResult(rawResult, talkSeconds);
  const recordingUrl = pick(body, ['recording_url', 'recordingUrl']);
  const endedAt = pick(body, ['end_time_of_call', 'endTimeOfCall']);
  const agentSid = body.agent_info?.agentSid ?? body.agentInfo?.agentSid ?? pick(body, ['agentSid', 'agent_sid']);
  const lead = customer ? await callingRepository.findLeadByPhone(pool, customer) : null;

  let call = callSid ? await callingRepository.findCallByProviderSid(pool, callSid) : null;
  if (!call) {
    // No log yet (e.g. the browser was closed): work out whose call it was.
    const byAgent = agentSid ? await callingRepository.findConnectionByAgentSid(tenantId, agentSid, line.line_id) : null;
    const lastCaller = !byAgent && lead ? await callingRepository.findLastCallerForLead(pool, lead.lead_id) : null;
    const userId = byAgent?.user_id || lastCaller?.user_id || lead?.owner_user_id;
    if (!userId) {
      console.error('[calling] Webhook call could not be matched to a user', { callSid, tenantId });
      return { ok: false, reason: 'no_matching_user' };
    }
    call = await callingRepository.insertCall(pool, {
      userId, leadId: lead?.lead_id, phoneNumber: customer, direction: inbound ? 'inbound' : 'outbound',
      provider: 'tcn', providerCallSid: callSid && String(callSid), lineId: line.line_id, status, ended: true,
    });
  }

  const updated = await callingRepository.applyCallResult(pool, call.call_id, {
    status,
    providerStatus: rawResult ? String(rawResult).slice(0, 80) : null,
    endedAt: endedAt ? new Date(endedAt) : null,
    durationSeconds: Number.isFinite(talkSeconds) ? Math.round(talkSeconds) : null,
    recordingUrl,
    leadId: lead?.lead_id,
    lineId: line.line_id,
    outcome: status === 'missed' ? 'No Answer' : null,
  });
  if (recordingUrl) await callingRepository.queueRecording(tenantId, call.call_id, recordingUrl);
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
  // TCN routes by extension number.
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

// ── Recordings ───────────────────────────────────────────────────────────────

const RECORDINGS_DIR = path.join(__dirname, '../../../uploads/call-recordings');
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

function audioExtension(buffer, contentType) {
  const looksWav = buffer.subarray(0, 4).toString() === 'RIFF';
  const looksMp3 = buffer.subarray(0, 3).toString() === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  if (contentType.includes('wav') || (!contentType.includes('mp') && looksWav)) return looksWav ? 'wav' : null;
  if (contentType.includes('mpeg') || contentType.includes('mp3') || looksMp3) return looksMp3 ? 'mp3' : null;
  return looksWav ? 'wav' : null;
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
      await callingRepository.setCallRecording(await companyPool(job.tenant_id), job.call_id, relative);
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
  if (!call.recording_object_key || !call.recording_object_key.startsWith('call-recordings/')) {
    throw ApiError.notFound(call.recording_url ? 'The recording is still being saved. Please try again shortly.' : 'This call has no recording.', 'CALL_RECORDING_NOT_READY');
  }
  const filePath = path.join(RECORDINGS_DIR, call.recording_object_key.slice('call-recordings/'.length));
  if (!path.resolve(filePath).startsWith(path.resolve(RECORDINGS_DIR))) throw ApiError.notFound('Recording not found.', 'CALL_RECORDING_NOT_FOUND');
  return { filePath, contentType: filePath.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg' };
}

// ── Warm transfer & conference ───────────────────────────────────────────────

/** Colleagues who have connected a phone line (TCN has no "list agents" API). */
async function listTransferTargets(tenantId, pool, userId) {
  const connections = (await callingRepository.listAgentConnections(tenantId)).filter((c) => c.user_id !== userId && !c.last_error);
  const unique = [...new Map(connections.map((c) => [c.user_id, c])).values()];
  const names = await callingRepository.findUserNames(pool, unique.map((c) => c.user_id));
  return unique.map((c) => ({ userId: c.user_id, name: names.get(c.user_id)?.user_name || 'Team member' }));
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
    body = { sessionSid: sid, destinationAgentId: String(target.agent_sid) };
  } else {
    const destination = toE164(phone, ctx.config.default_country_code);
    const callerId = toE164(ctx.line.caller_id, ctx.config.default_country_code);
    if (!destination) throw ApiError.badRequest('Please enter a valid phone number.', 'CALLING_INVALID_NUMBER');
    label = destination;
    detail = destination;
    body = { sessionSid: sid, callerId, destination };
  }

  const record = { callId, userId, targetType: type, targetLabel: label, targetDetail: detail, sessionSid: sid };
  try {
    await withTcn(ctx, (cfg, token) => tcn.startTransfer(cfg, token, type, body));
  } catch (err) {
    await callingRepository.insertTransfer(pool, { ...record, status: 'failed', error: String(err.message).slice(0, 250) });
    throw err;
  }
  return toTransferView(await callingRepository.insertTransfer(pool, record));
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
async function listTransferMembers(tenantId, userId, { sessionSid }) {
  const ctx = await sessionContext(tenantId, userId);
  const raw = await withTcn(ctx, (cfg, token) => tcn.getAgentStatus(cfg, token, { sessionSid, keepAlive: false }));
  return (raw?.transferMembers || []).map((m) => ({
    id: m.identifier,
    label: m.displayLabel || m.phoneNumber || 'Participant',
    phone: m.phoneNumber || null,
    isAgent: /AGENT/i.test(String(m.memberType || '')),
    muted: Boolean(m.isMuted),
  }));
}

async function completeTransfer(tenantId, pool, userId) {
  const open = await requireOpenTransfer(pool, userId);
  const ctx = await sessionContext(tenantId, userId);
  const body = { sessionSid: open.session_sid };
  if (open.target_type === 'number') {
    body.memberIdentifiers = (await listTransferMembers(tenantId, userId, { sessionSid: open.session_sid })).map((m) => m.id);
  }
  await withTcn(ctx, (cfg, token) => tcn.approveTransfer(cfg, token, open.target_type, body));
  await callingRepository.closeTransfer(pool, open.transfer_id, { status: 'completed' });
  if (open.call_id) await callingRepository.updateCall(pool, open.call_id, { endReason: `Transferred to ${open.target_label}` });
  return { completed: true };
}

async function cancelCallTransfer(tenantId, pool, userId) {
  const open = await requireOpenTransfer(pool, userId);
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.cancelTransfer(cfg, token, open.target_type, { sessionSid: open.session_sid }));
  await callingRepository.closeTransfer(pool, open.transfer_id, { status: 'cancelled' });
  return { cancelled: true };
}

async function setTransferMemberMuted(tenantId, userId, { sessionSid, memberId, mute }) {
  const ctx = await sessionContext(tenantId, userId);
  await withTcn(ctx, (cfg, token) => tcn.setTransferMemberMuted(cfg, token, { sessionSid, memberIdentifier: memberId, mute }));
  return { muted: mute };
}

/** Brings everyone together: unmute the held caller, otherwise take the call off hold. */
async function startConference(tenantId, pool, userId) {
  const open = await requireOpenTransfer(pool, userId);
  const ctx = await sessionContext(tenantId, userId);
  const members = await listTransferMembers(tenantId, userId, { sessionSid: open.session_sid });
  const held = members.filter((m) => m.muted && !m.isAgent);
  if (held.length) {
    for (const member of held) {
      await withTcn(ctx, (cfg, token) => tcn.setTransferMemberMuted(cfg, token, { sessionSid: open.session_sid, memberIdentifier: member.id, mute: false }));
    }
  } else {
    await withTcn(ctx, (cfg, token) => tcn.resumeCall(cfg, token, { sessionSid: open.session_sid }));
  }
  await callingRepository.closeTransfer(pool, open.transfer_id, { conferenced: true });
  return { conferenced: true };
}

/** The call ended with a transfer still open. */
async function forgetTransfer(pool, userId) {
  const open = await callingRepository.findOpenTransfer(pool, userId);
  if (open) await callingRepository.closeTransfer(pool, open.transfer_id, { status: 'ended' });
  return { ok: true };
}

// ── Auto dialer (TCN Lead Drip) ──────────────────────────────────────────────

async function saveDialerSettings(tenantId, input) {
  const config = await callingRepository.findConfig(tenantId);
  if (!config) throw ApiError.conflict('Save the phone account first.', 'CALLING_NOT_SET_UP');
  await callingRepository.saveDialerSettings(tenantId, {
    tokenEncrypted: input.token ? encrypt(input.token) : null,
    backofficeUrl: input.backofficeUrl,
    importTemplate: input.importTemplate,
    scheduleTemplate: input.scheduleTemplate,
    country: input.country,
    columns: input.columns,
  });
  return getTenantSetup(tenantId);
}

/** Creates a TCN auto dialer campaign with the chosen leads; TCN calls them and connects answered calls. */
async function pushToDialer(tenantId, pool, userId, { leadIds, name }) {
  const config = await callingRepository.findConfig(tenantId);
  if (!config || config.status !== 'active') throw ApiError.conflict('Calling is not on.', 'CALLING_NOT_AVAILABLE');
  const dialer = await callingRepository.findDialerSettings(tenantId);
  if (!dialer?.lead_drip_token_encrypted || !dialer.import_template_number || !dialer.schedule_template_number) {
    throw ApiError.conflict('The auto dialer has not been set up for your company yet. Please contact your service provider.', 'CALLING_DIALER_NOT_SET_UP');
  }

  const leads = await callingRepository.findLeadsByIds(pool, leadIds);
  const valid = leads
    .map((lead) => ({ ...lead, phone: toLocalNumber(lead.phone, config.default_country_code) }))
    .filter((lead) => lead.phone);
  if (!valid.length) throw ApiError.badRequest('None of the chosen leads has a valid phone number.', 'CALLING_DIALER_NO_NUMBERS');

  const columns = String(dialer.lead_drip_columns || 'Phone Number,Customer Name,Lead Code').split(',').map((c) => c.trim()).filter(Boolean);
  const valueFor = (column, lead) => {
    const c = column.toLowerCase();
    if (/phone|mobile|number/.test(c)) return lead.phone;
    if (/name/.test(c)) return lead.name;
    if (/code|id|ref/.test(c)) return lead.lead_id;
    return '';
  };
  const token = decrypt(dialer.lead_drip_token_encrypted);
  const description = (name || `CRM campaign ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`).slice(0, 120);
  const common = { description, country: dialer.lead_drip_country || '', importTemplate: dialer.import_template_number, columns };
  const dialerConfig = { backoffice_url: dialer.backoffice_url };

  let taskSid;
  let added;
  try {
    taskSid = await tcn.createDialerCampaign(dialerConfig, token, { ...common, scheduleTemplate: dialer.schedule_template_number });
    if (!taskSid) throw new tcn.TcnError('TCN did not return a campaign number.', { code: 'TCN_DIALER_FAILED' });
    added = await tcn.addDialerLeads(dialerConfig, token, { ...common, taskSid, rows: valid.map((lead) => columns.map((col) => valueFor(col, lead))) });
  } catch (err) {
    if (err instanceof tcn.TcnError && err.code === 'TCN_DIALER_AUTH') {
      throw ApiError.conflict('The auto dialer login was not accepted. Please contact your service provider.', 'CALLING_DIALER_AUTH');
    }
    throw toApiError(err);
  }

  const campaign = await callingRepository.insertCampaign(pool, { taskSid, name: description, createdBy: userId, leads: valid });
  return {
    campaignId: campaign.campaign_id,
    sent: Number(added) || valid.length,
    skipped: leadIds.length - valid.length,
  };
}

module.exports = {
  // Super Admin setup
  saveDialerSettings,
  // incoming / auto dialer calls
  registerIncoming,
  acceptIncoming,
  declineIncoming,
  lookupCaller,
  // webhooks
  handleCallResult,
  routeCallback,
  setMyExtension,
  // recordings
  processRecordingJobs,
  getRecordingFile,
  // transfer & conference
  listTransferTargets,
  startCallTransfer,
  getOpenTransfer,
  listTransferMembers,
  completeTransfer,
  cancelCallTransfer,
  setTransferMemberMuted,
  startConference,
  forgetTransfer,
  // auto dialer
  pushToDialer,
  listTenants,
  getTenantSetup,
  saveConfig,
  setPaused,
  removeConfig,
  addLine,
  updateLine,
  removeLine,
  // workspace
  getStatus,
  getIntegrationCard,
  activate,
  deactivate,
  listTeam,
  startConnect,
  finishConnect,
  disconnect,
  goOnline,
  getAgentStatus,
  setReady,
  setAvailability,
  goOffline,
  dial,
  hold,
  resume,
  keypad,
  hangUp,
  updateCallResult,
  // exposed for unit tests
  _internals: { toLocalNumber, toE164, toApiError, redirectUri, mapResult, customerFromRows, audioExtension, isPublicUrl },
};
