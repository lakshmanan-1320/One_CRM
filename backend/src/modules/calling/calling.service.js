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
const fsSync = require('fs');
const path = require('path');
const ApiError = require('../../common/errors/ApiError');
const secretBox = require('../../common/utils/secretBox');
const callingRepository = require('./calling.repository');
const dialerService = require('./dialer.service');
const dialerRepository = require('./dialer.repository');
const { toE164, toLocalNumber } = require('./calling.utils');
const tcn = require('./tcn.client');
const { resolveById } = require('../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../infrastructure/tenant/TenantConnectionManager');

const CALLING_FEATURE = 'comm_calling';
const PROVIDER_FEATURE = 'comm_calling_tcn';

const DEFAULTS = {
  authUrl: 'https://auth.tcn.com/authorize',
  tokenUrl: 'https://auth.tcn.com/oauth/token',
  apiBaseUrl: 'https://api.bom.tcn.com',
  sipDomain: 'sg-webphone.tcnp3.com',
  audience: 'https://api.bom.tcn.com/',
};

const STATUS_MESSAGES = {
  not_set_up: 'Calling has not been set up for your company yet. Please contact your service provider.',
  draft: 'Calling setup is not complete yet. Please contact your service provider.',
  suspended: 'Calling has been paused by your service provider.',
  ready: 'Calling is ready but not turned on yet.',
};

const {
  TERMINAL_STATUSES, reasonText, defaultReason, defaultEndedBy, fromSipCode, fromProviderResult,
} = require('./callOutcome');

/** A call nobody has reported on for this long is closed as "not confirmed". */
const STALE_CALL_MINUTES = Number(process.env.CALL_STALE_MINUTES) || 10;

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

/** Maps TCN failures to messages a non-technical user can act on. */
function toApiError(err) {
  if (!(err instanceof tcn.TcnError)) return err;
  if (/HoldTransferMemberEvent/i.test(err.message)) {
    return new ApiError(400, 'CALLING_INVALID_STATE', 'Cannot put member on hold during private consultation. Use "Conference" to speak together.');
  }
  if (/WarmOutboundTransferCancelEvent/i.test(err.message)) {
    return new ApiError(400, 'CALLING_INVALID_STATE', 'Transfer party answered. Reconnecting to caller...');
  }
  if (/WarmOutboundTransferApproveEvent/i.test(err.message)) {
    return new ApiError(400, 'CALLING_TARGET_NOT_ANSWERED', 'The transfer recipient has not answered yet. Please wait for them to pick up before completing the transfer.');
  }
  if (/failed to get destination agent's current session/i.test(err.message)) {
    return new ApiError(400, 'CALLING_TARGET_OFFLINE', 'This colleague is currently offline. They must be logged into their softphone to receive a transfer call.');
  }
  if (/unable to unhold caller/i.test(err.message)) {
    return new ApiError(400, 'CALLING_ALREADY_ACTIVE', 'This participant is already active in the conference.');
  }
  if (/does not handle event/i.test(err.message)) {
    return new ApiError(400, 'CALLING_INVALID_STATE', 'This action is not available in the current call state.');
  }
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

function toAccountView(account) {
  if (!account) return null;
  return {
    accountId: account.account_id,
    tenantId: account.tenant_id,
    name: account.name,
    clientId: account.client_id,
    hasClientSecret: Boolean(account.client_secret_encrypted),
    hasFallbackRefreshToken: Boolean(account.fallback_refresh_token_encrypted),
    authUrl: account.auth_url,
    tokenUrl: account.token_url,
    apiBaseUrl: account.api_base_url,
    sipDomain: account.sip_domain,
    audience: account.audience,
    redirectUri: account.redirect_uri || '',
    defaultCountryCode: account.default_country_code,
    countrySid: account.country_sid,
    isDefault: Boolean(account.is_default),
    status: account.status || 'active',
    activatedAt: account.activated_at,
    createdAt: account.created_at,
    updatedAt: account.updated_at,
  };
}

function toLineView(line) {
  return {
    lineId: line.line_id,
    accountId: line.account_id || null,
    name: line.name,
    callerId: line.caller_id,
    clientSid: line.client_sid,
    series: line.series || 'Standard',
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
  const [config, accounts, lines, connections, entitled] = await Promise.all([
    callingRepository.findConfig(tenantId),
    callingRepository.listAccounts(tenantId),
    callingRepository.listLines(tenantId),
    callingRepository.listAgentConnections(tenantId),
    isEntitled(tenantId),
  ]);
  const dialer = config ? await callingRepository.findDialerSettings(tenantId) : null;

  const lineToAccount = new Map(lines.map((l) => [l.line_id, l.account_id]));
  const defaultAccount = accounts.find((a) => a.is_default) || accounts[0] || null;
  const accountAgentCounts = new Map();
  connections.forEach((conn) => {
    const accId = lineToAccount.get(conn.line_id) || defaultAccount?.account_id;
    if (accId) {
      accountAgentCounts.set(accId, (accountAgentCounts.get(accId) || 0) + 1);
    }
  });

  const accountViews = accounts.map((acc) => {
    const accLines = lines.filter((l) => l.account_id === acc.account_id || (!l.account_id && acc.is_default));
    return {
      ...toAccountView(acc),
      linesCount: accLines.length,
      connectedAgentsCount: accountAgentCounts.get(acc.account_id) || 0,
      lines: accLines.map(toLineView),
      isConnected: Boolean(acc.fallback_refresh_token_encrypted) || (accountAgentCounts.get(acc.account_id) || 0) > 0,
    };
  });

  return {
    tenant: { tenantId: tenant.tenant_id, tenantName: tenant.tenant_name, companyCode: tenant.company_code },
    callingEnabled: entitled,
    config: toConfigView(config),
    accounts: accountViews,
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

async function addAccount(tenantId, input) {
  await requireTenant(tenantId);
  if (!(await isEntitled(tenantId))) {
    throw ApiError.forbidden('Calling is not turned on for this company. Enable Calling and TCN in Module Assignment first.', 'CALLING_NOT_ENABLED');
  }
  if (!input.name?.trim()) throw ApiError.badRequest('Account name is required.', 'ACCOUNT_NAME_REQUIRED');
  if (!input.clientId?.trim()) throw ApiError.badRequest('Client ID is required.', 'CLIENT_ID_REQUIRED');
  if (!input.clientSecret?.trim()) throw ApiError.badRequest('Client Secret is required.', 'CLIENT_SECRET_REQUIRED');

  const existingAccounts = await callingRepository.listAccounts(tenantId);
  const isDefault = input.isDefault !== undefined ? Boolean(input.isDefault) : existingAccounts.length === 0;

  const account = await callingRepository.createAccount(tenantId, {
    name: input.name.trim(),
    clientId: input.clientId.trim(),
    clientSecretEncrypted: encrypt(input.clientSecret.trim()),
    fallbackRefreshTokenEncrypted: input.fallbackRefreshToken?.trim() ? encrypt(input.fallbackRefreshToken.trim()) : null,
    authUrl: input.authUrl?.trim() || DEFAULTS.authUrl,
    tokenUrl: input.tokenUrl?.trim() || DEFAULTS.tokenUrl,
    apiBaseUrl: input.apiBaseUrl?.trim() || DEFAULTS.apiBaseUrl,
    sipDomain: input.sipDomain?.trim() || DEFAULTS.sipDomain,
    audience: input.audience?.trim() || DEFAULTS.audience,
    defaultCountryCode: input.defaultCountryCode || '91',
    countrySid: input.countrySid || '10',
    redirectUri: input.redirectUri?.trim() || null,
    isDefault,
    status: input.status || 'active',
  });

  if (isDefault || existingAccounts.length === 0) {
    await callingRepository.upsertConfig(tenantId, {
      clientId: account.client_id,
      clientSecretEncrypted: account.client_secret_encrypted,
      authUrl: account.auth_url,
      tokenUrl: account.token_url,
      apiBaseUrl: account.api_base_url,
      sipDomain: account.sip_domain,
      audience: account.audience,
      redirectUri: account.redirect_uri,
      defaultCountryCode: account.default_country_code,
      countrySid: account.country_sid,
      status: 'active',
    });
  }

  await refreshSetupStatus(tenantId);
  return toAccountView(account);
}

async function updateAccount(tenantId, accountId, changes) {
  const existing = await callingRepository.findAccount(tenantId, accountId);
  if (!existing) throw ApiError.notFound('TCN Account not found.', 'ACCOUNT_NOT_FOUND');

  const updateData = {};
  if (changes.name !== undefined) updateData.name = changes.name.trim();
  if (changes.clientId !== undefined) updateData.clientId = changes.clientId.trim();
  if (changes.clientSecret && changes.clientSecret.trim()) updateData.clientSecretEncrypted = encrypt(changes.clientSecret.trim());
  if (changes.fallbackRefreshToken !== undefined) {
    updateData.fallbackRefreshTokenEncrypted = changes.fallbackRefreshToken?.trim()
      ? encrypt(changes.fallbackRefreshToken.trim())
      : null;
  }
  if (changes.authUrl !== undefined) updateData.authUrl = changes.authUrl?.trim() || DEFAULTS.authUrl;
  if (changes.tokenUrl !== undefined) updateData.tokenUrl = changes.tokenUrl?.trim() || DEFAULTS.tokenUrl;
  if (changes.apiBaseUrl !== undefined) updateData.apiBaseUrl = changes.apiBaseUrl?.trim() || DEFAULTS.apiBaseUrl;
  if (changes.sipDomain !== undefined) updateData.sipDomain = changes.sipDomain?.trim() || DEFAULTS.sipDomain;
  if (changes.audience !== undefined) updateData.audience = changes.audience?.trim() || DEFAULTS.audience;
  if (changes.defaultCountryCode !== undefined) updateData.defaultCountryCode = changes.defaultCountryCode;
  if (changes.countrySid !== undefined) updateData.countrySid = changes.countrySid;
  if (changes.redirectUri !== undefined) updateData.redirectUri = changes.redirectUri?.trim() || null;
  if (changes.isDefault !== undefined) updateData.isDefault = Boolean(changes.isDefault);
  if (changes.status !== undefined) updateData.status = changes.status;

  const updated = await callingRepository.updateAccount(tenantId, accountId, updateData);

  if (updated.is_default) {
    await callingRepository.upsertConfig(tenantId, {
      clientId: updated.client_id,
      clientSecretEncrypted: updated.client_secret_encrypted,
      authUrl: updated.auth_url,
      tokenUrl: updated.token_url,
      apiBaseUrl: updated.api_base_url,
      sipDomain: updated.sip_domain,
      audience: updated.audience,
      redirectUri: updated.redirect_uri,
      defaultCountryCode: updated.default_country_code,
      countrySid: updated.country_sid,
      status: updated.status,
    });
  }

  await refreshSetupStatus(tenantId);
  return toAccountView(updated);
}

async function deleteAccount(tenantId, accountId) {
  const existing = await callingRepository.findAccount(tenantId, accountId);
  if (!existing) throw ApiError.notFound('TCN Account not found.', 'ACCOUNT_NOT_FOUND');

  const defaultAcc = await callingRepository.findDefaultAccount(tenantId);
  // Re-assign or delete lines belonging to this account
  const remaining = (await callingRepository.listAccounts(tenantId)).filter((a) => a.account_id !== accountId);
  const fallbackAccountId = remaining[0]?.account_id || null;
  await masterDb.query(
    'UPDATE public.tenant_call_lines SET account_id = $1 WHERE tenant_id = $2 AND account_id = $3',
    [fallbackAccountId, tenantId, accountId]
  );
  await callingRepository.deleteAccount(tenantId, accountId);

  if (existing.is_default && remaining.length > 0) {
    await callingRepository.setDefaultAccount(tenantId, remaining[0].account_id);
  }

  await refreshSetupStatus(tenantId);
  return { removed: true };
}

async function setDefaultAccount(tenantId, accountId) {
  const existing = await callingRepository.findAccount(tenantId, accountId);
  if (!existing) throw ApiError.notFound('TCN Account not found.', 'ACCOUNT_NOT_FOUND');

  await callingRepository.setDefaultAccount(tenantId, accountId);

  await callingRepository.upsertConfig(tenantId, {
    clientId: existing.client_id,
    clientSecretEncrypted: existing.client_secret_encrypted,
    authUrl: existing.auth_url,
    tokenUrl: existing.token_url,
    apiBaseUrl: existing.api_base_url,
    sipDomain: existing.sip_domain,
    audience: existing.audience,
    redirectUri: existing.redirect_uri,
    defaultCountryCode: existing.default_country_code,
    countrySid: existing.country_sid,
    status: existing.status,
  });

  return toAccountView(await callingRepository.findAccount(tenantId, accountId));
}

async function getAccountSecrets(tenantId, accountId) {
  const account = await callingRepository.findAccount(tenantId, accountId);
  if (!account) throw ApiError.notFound('TCN Account not found.', 'ACCOUNT_NOT_FOUND');
  return {
    clientSecret: account.client_secret_encrypted ? decrypt(account.client_secret_encrypted) : '',
    fallbackRefreshToken: account.fallback_refresh_token_encrypted ? decrypt(account.fallback_refresh_token_encrypted) : '',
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
  let accountId = input.accountId || null;
  if (!accountId) {
    const defaultAccount = await callingRepository.findDefaultAccount(tenantId);
    accountId = defaultAccount?.account_id || null;
  }
  const existingLines = await callingRepository.listLines(tenantId, { accountId });
  const line = await callingRepository.createLine(tenantId, {
    accountId,
    name: input.name,
    callerId: input.callerId,
    clientSid: input.clientSid,
    series: input.series || 'Standard',
    webhookSecretEncrypted: input.webhookSecret ? encrypt(input.webhookSecret) : null,
    isDefault: input.isDefault || existingLines.length === 0,
  });
  if (line.is_default) await callingRepository.clearDefaultLine(tenantId, line.line_id);
  await refreshSetupStatus(tenantId);
  return toLineView(line);
}

async function updateLine(tenantId, lineId, changes) {
  const updated = await callingRepository.updateLine(tenantId, lineId, {
    accountId: changes.accountId,
    name: changes.name,
    callerId: changes.callerId,
    clientSid: changes.clientSid,
    series: changes.series,
    webhookSecretEncrypted: changes.webhookSecret ? encrypt(changes.webhookSecret) : undefined,
    isDefault: changes.isDefault,
    isActive: changes.isActive,
  });
  if (!updated) throw ApiError.notFound('Caller line not found.', 'CALLING_LINE_NOT_FOUND');
  if (changes.isDefault) await callingRepository.clearDefaultLine(tenantId, lineId);
  await refreshSetupStatus(tenantId);
  return toLineView(updated);
}

async function setDefaultLine(tenantId, lineId) {
  const line = await callingRepository.findLine(tenantId, lineId);
  if (!line) throw ApiError.notFound('Caller line not found.', 'CALLING_LINE_NOT_FOUND');
  await callingRepository.clearDefaultLine(tenantId, lineId);
  const updated = await callingRepository.updateLine(tenantId, lineId, { isDefault: true });
  await refreshSetupStatus(tenantId);
  return toLineView(updated);
}

async function removeLine(tenantId, lineId) {
  const removed = await callingRepository.removeLine(tenantId, lineId);
  if (!removed) throw ApiError.notFound('Caller line not found.', 'CALLING_LINE_NOT_FOUND');
  await refreshSetupStatus(tenantId);
  return { removed: true };
}

// ── Super Admin: Tenant Users & Softphone Accounts ─────────────────────────

async function listTenantUsersWithSoftphone(tenantId) {
  await requireTenant(tenantId);
  let users = [];
  try {
    const tenantPool = getTenantPool(tenantId, await resolveById(tenantId));
    users = await callingRepository.listTenantUsers(tenantPool);
  } catch (err) {
    console.warn('[calling] Could not load tenant users:', err.message);
  }

  const [lines, connections] = await Promise.all([
    callingRepository.listLines(tenantId, { activeOnly: true }),
    callingRepository.listAgentConnections(tenantId),
  ]);

  const connectionsByUser = new Map();
  connections.forEach((c) => {
    if (!connectionsByUser.has(c.user_id)) connectionsByUser.set(c.user_id, []);
    connectionsByUser.get(c.user_id).push(c);
  });

  return users.map((u) => {
    const userConns = connectionsByUser.get(u.user_id) || [];
    const connByLine = new Map(userConns.map((c) => [c.line_id, c]));
    const userLines = lines.map((l) => {
      const c = connByLine.get(l.line_id);
      return {
        lineId: l.line_id,
        name: l.name,
        callerId: l.caller_id,
        clientSid: l.client_sid,
        series: l.series || 'Standard',
        isDefault: l.is_default,
        isConnected: Boolean(c?.refresh_token_encrypted),
        agentSid: c?.agent_sid || null,
        huntGroupSid: c?.hunt_group_sid || null,
        extensionNumber: c?.extension_number || null,
        softphoneUsername: c?.softphone_username || null,
      };
    });
    const connectedCount = userLines.filter((l) => l.isConnected).length;
    return {
      userId: u.user_id,
      name: u.user_name,
      email: u.email,
      mobile: u.mobile,
      status: u.user_status,
      roleName: u.role_name || 'Member',
      roleCode: u.role_code || 'member',
      connectedLinesCount: connectedCount,
      totalLinesCount: lines.length,
      lines: userLines,
    };
  });
}

async function getUserSoftphoneAccounts(tenantId, userId) {
  await requireTenant(tenantId);
  let user = null;
  try {
    const tenantPool = getTenantPool(tenantId, await resolveById(tenantId));
    user = await callingRepository.findTenantUser(tenantPool, userId);
  } catch (err) {
    console.warn('[calling] Could not load tenant user:', err.message);
  }
  if (!user) throw ApiError.notFound('Tenant user not found.', 'USER_NOT_FOUND');

  const rows = await callingRepository.listUserAgentConnections(tenantId, userId);
  const accounts = rows.map((r) => ({
    lineId: r.line_id,
    accountId: r.account_id,
    accountName: r.account_name || 'Default',
    lineName: r.line_name,
    callerId: r.caller_id,
    clientSid: r.client_sid,
    series: r.series || 'Standard',
    isDefault: r.is_default,
    isConnected: Boolean(r.has_token || r.agent_sid),
    // Signed in to TCN: agent ID and hunt group come from TCN and can't be edited.
    signedIn: Boolean(r.has_token),
    softphoneUsername: r.softphone_username || '',
    agentSid: r.agent_sid || '',
    huntGroupSid: r.hunt_group_sid || '',
    extensionNumber: r.extension_number || '',
    lastError: r.last_error || null,
  }));

  return {
    user: {
      userId: user.user_id,
      name: user.user_name,
      email: user.email,
      roleName: user.role_name,
      status: user.user_status,
    },
    accounts,
  };
}

async function saveUserSoftphoneAccounts(tenantId, userId, payload) {
  await requireTenant(tenantId);
  const items = Array.isArray(payload) ? payload : payload?.lines || payload?.accounts || [];
  for (const item of items) {
    if (!item.lineId) continue;
    const hasData = Boolean(
      (item.softphoneUsername && item.softphoneUsername.trim()) ||
      (item.agentSid && String(item.agentSid).trim()) ||
      (item.huntGroupSid && String(item.huntGroupSid).trim()) ||
      (item.extensionNumber && String(item.extensionNumber).trim()) ||
      (item.extension && String(item.extension).trim())
    );
    if (!hasData) {
      const existing = await callingRepository.findAgentConnection(tenantId, userId, item.lineId).catch(() => null);
      if (!existing) continue;
    }
    await callingRepository.upsertAgentSoftphoneConfig(tenantId, {
      userId,
      lineId: item.lineId,
      softphoneUsername: item.softphoneUsername,
      agentSid: item.agentSid,
      huntGroupSid: item.huntGroupSid,
      extensionNumber: item.extensionNumber || item.extension || null,
    });
  }
  return getUserSoftphoneAccounts(tenantId, userId);
}

async function startConnectForUser(tenantId, targetUserId, lineId, requestedOrigin) {
  let targetEmail = null;
  try {
    const tenantPool = getTenantPool(tenantId, await resolveById(tenantId));
    const u = await callingRepository.findTenantUser(tenantPool, targetUserId);
    targetEmail = u?.email;
  } catch (_) {}
  return startConnect(tenantId, { userId: targetUserId, email: targetEmail }, lineId, requestedOrigin);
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
  const hasFallback = Boolean(config?.fallback_refresh_token_encrypted);
  const lineViews = lines.map((line) => {
    const myConn = user ? mine.get(line.line_id) : null;
    const isDirectlyConnected = user ? Boolean(myConn && myConn.refresh_token_encrypted) : undefined;
    const isUsable = user ? (isDirectlyConnected || hasFallback) : undefined;
    return {
      lineId: line.line_id,
      accountId: line.account_id,
      name: line.name,
      callerId: line.caller_id,
      series: line.series || 'Standard',
      clientSid: line.client_sid,
      isDefault: line.is_default,
      connected: isUsable,
      needsReconnect: user ? Boolean(mine.get(line.line_id)?.last_error) : undefined,
      extension: user ? extensions.get(line.line_id) || '' : undefined,
    };
  });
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
  const line = await callingRepository.findLine(tenantId, lineId);
  if (!line || !line.is_active) throw ApiError.notFound('Phone line not found.', 'CALLING_LINE_NOT_FOUND');

  const config = (line.account_id ? await callingRepository.findAccount(tenantId, line.account_id) : null)
    || await callingRepository.findConfig(tenantId);
  if (!config || !['ready', 'active'].includes(config.status)) {
    throw ApiError.conflict(STATUS_MESSAGES[config?.status || 'not_set_up'], 'CALLING_NOT_AVAILABLE');
  }

  const conn = await callingRepository.findAgentConnection(tenantId, auth.userId, lineId).catch(() => null);
  const username = conn?.softphone_username || auth.email || null;
  const billingId = line.client_sid || config.client_sid;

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
    authorizationUrl: tcn.buildAuthorizeUrl(config, {
      clientId: config.client_id,
      redirectUri: redirectUri(config),
      state,
      billingId,
      username,
    }),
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
    const line = ctx.line_id ? await callingRepository.findLine(ctx.tenant_id, ctx.line_id) : null;
    const config = (line?.account_id ? await callingRepository.findAccount(ctx.tenant_id, line.account_id) : null)
      || await callingRepository.findConfig(ctx.tenant_id);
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
      huntGroupSid: huntGroupFrom(agent, skills),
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
  const line = await callingRepository.findLine(tenantId, lineId);
  if (!line || !line.is_active) throw ApiError.notFound('Phone line not found.', 'CALLING_LINE_NOT_FOUND');

  const [config, connection] = await Promise.all([
    (line.account_id ? callingRepository.findAccount(tenantId, line.account_id) : null) || callingRepository.findConfig(tenantId),
    callingRepository.findAgentConnection(tenantId, userId, lineId),
  ]);
  if (!config || config.status !== 'active') {
    throw ApiError.conflict(STATUS_MESSAGES[config?.status || 'not_set_up'] || 'Calling is not on.', 'CALLING_NOT_AVAILABLE');
  }

  let effectiveConnection = connection;
  if (!effectiveConnection && config.fallback_refresh_token_encrypted) {
    effectiveConnection = {
      connection_id: null,
      user_id: userId,
      line_id: lineId,
      agent_sid: line.client_sid || '0',
      access_token_encrypted: null,
      refresh_token_encrypted: config.fallback_refresh_token_encrypted,
      token_expires_at: 0,
      isFallback: true,
    };
  } else if (effectiveConnection && !effectiveConnection.refresh_token_encrypted && config.fallback_refresh_token_encrypted) {
    effectiveConnection = {
      ...effectiveConnection,
      refresh_token_encrypted: config.fallback_refresh_token_encrypted,
      isFallback: true,
    };
  }
  if (!effectiveConnection || !effectiveConnection.refresh_token_encrypted) {
    throw ApiError.conflict('Your phone line is not connected yet. Please sign in to your TCN account.', 'CALLING_NOT_CONNECTED');
  }
  return { config, line, connection: effectiveConnection };
}

async function accessToken(ctx, { force = false } = {}) {
  const { config, connection } = ctx;
  if (connection.isFallback) {
    if (connection.cachedToken && connection.cachedExpiresAt > Date.now() + 60_000 && !force) {
      return connection.cachedToken;
    }
    const tokens = await tcn.refreshAccessToken(config, {
      clientId: config.client_id,
      clientSecret: decrypt(config.client_secret_encrypted),
      refreshToken: decrypt(connection.refresh_token_encrypted),
    });
    connection.cachedToken = tokens.accessToken;
    connection.cachedExpiresAt = Date.now() + tokens.expiresIn * 1000;
    return tokens.accessToken;
  }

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

/**
 * The agent's hunt group: getcurrentagent returns it as huntGroupSid; getagentskills
 * only lists it as a "TCN_HG_<sid>" skill key.
 */
function huntGroupFrom(agent, skillsResult) {
  const direct = agent?.huntGroupSid ?? agent?.hunt_group_sid ?? skillsResult?.huntGroupSid ?? skillsResult?.hunt_group_id;
  if (direct && String(direct) !== '0') return String(direct);
  const key = Object.keys(skillsResult?.skills || {}).find((k) => /^TCN_HG_\d+$/.test(k));
  return key ? key.slice('TCN_HG_'.length) : null;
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
      // If TCN session is already in requested state, transitioning, or FSM reports state does not handle event:
      // (e.g. state READY does not handle event fsm.SetReadyEvent, or CALLING_INVALID_STATE)
      // The agent IS ALREADY in the desired state. This is a complete success for the user's intent!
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
async function updateCallResult(pool, userId, callId, { status, outcome, reason, endedBy, sipCode }) {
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
    // Rang while the agent was already on a call: the softphone turned it away.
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
  // Auto dialer calls are OUTBOUND on TCN's side: mark the campaign number connected.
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

// ── TCN webhooks (server to server) ──────────────────────────────────────────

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

/** TCN result text or code -> call status (kept for callers that only need the status). */
function mapResult(raw, talkSeconds, options) {
  return fromProviderResult(raw, talkSeconds, options).status;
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
  const mapped = fromProviderResult(rawResult, talkSeconds, { inbound });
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
      provider: 'tcn', providerCallSid: callSid && String(callSid), lineId: line.line_id, status: mapped.status, ended: true,
    });
  }

  // TCN's result is final, except it never downgrades a call the softphone saw
  // answered, or turns a finished call back into "answered".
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

  // Auto dialer: the campaign number gets this attempt's result (click-to-call is "manual").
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

/**
 * Closes calls the softphone stopped reporting on (browser closed, crash) as
 * "not confirmed". Called by calling.worker.js; TCN's result can still fix them.
 */
async function closeStaleCalls() {
  let closed = 0;
  for (const tenantId of await callingRepository.listCallingTenantIds()) {
    try {
      const pool = await companyPool(tenantId);
      const rows = await callingRepository.closeStaleCalls(pool, { minutes: STALE_CALL_MINUTES, endReason: reasonText('app_closed') });
      for (const row of rows) {
        await callingRepository.addCallEvent(pool, row.call_id, 'closed_by_system', { reason: reasonText('app_closed') }, 'system');
      }
      closed += rows.length;
    } catch (err) {
      console.error('[calling] Could not close stale calls', { tenantId, error: err.message });
    }
  }
  return { closed };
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
      const pool = await companyPool(job.tenant_id);
      await callingRepository.setCallRecording(pool, job.call_id, relative);
      await callingRepository.addCallEvent(pool, job.call_id, 'recording_saved', {}, 'system');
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

  if (call.recording_object_key && call.recording_object_key.startsWith('call-recordings/')) {
    const filePath = path.join(RECORDINGS_DIR, call.recording_object_key.slice('call-recordings/'.length));
    if (path.resolve(filePath).startsWith(path.resolve(RECORDINGS_DIR)) && fsSync.existsSync(filePath)) {
      return { filePath, contentType: filePath.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg' };
    }
  }

  // If we have a recording_url, fetch on-demand so playback never fails
  if (call.recording_url) {
    try {
      const { buffer, contentType } = await tcn.downloadRecording(call.recording_url);
      const ext = audioExtension(buffer, contentType) || 'mp3';
      const tenantId = call.tenant_id || '0742cfb6-55cd-4d25-acdf-8fe65cd5129a';
      const relative = `call-recordings/${tenantId}/${call.call_id}.${ext}`;
      await fs.mkdir(path.join(RECORDINGS_DIR, tenantId), { recursive: true });
      const destPath = path.join(RECORDINGS_DIR, tenantId, `${call.call_id}.${ext}`);
      await fs.writeFile(destPath, buffer);
      await callingRepository.setCallRecording(pool, call.call_id, relative);
      return { filePath: destPath, contentType: ext === 'wav' ? 'audio/wav' : 'audio/mpeg' };
    } catch (err) {
      console.warn(`[calling] On-demand recording download failed: ${err.message}`);
    }
  }

  throw ApiError.notFound(call.recording_url ? 'The recording is still being saved. Please try again shortly.' : 'This call has no recording.', 'CALL_RECORDING_NOT_READY');
}

// ── Warm transfer & conference ───────────────────────────────────────────────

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

  const record = { callId, userId, targetType: type, targetLabel: label, targetDetail: detail, sessionSid: sid };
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
    await callingRepository.updateCall(pool, open.call_id, { endReason: `Transferred to ${open.target_label}` });
    await callingRepository.addCallEvent(pool, open.call_id, 'transfer_completed', {
      type: open.target_type,
      targetLabel: open.target_label,
    });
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
      // Even if TCN cancelTransfer threw an unexpected error, proceed to unhold caller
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
    await callingRepository.addCallEvent(pool, open.call_id, 'conference_started', {
      type: open.target_type,
      targetLabel: open.target_label,
    });
  }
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

async function getCallLogsFilterOptions(tenantId, pool) {
  return callingRepository.getCallLogsFilterOptions(pool, tenantId);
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
  // Super Admin setup
  addAccount,
  updateAccount,
  deleteAccount,
  setDefaultAccount,
  getAccountSecrets,
  setDefaultLine,
  listTenantUsersWithSoftphone,
  getUserSoftphoneAccounts,
  saveUserSoftphoneAccounts,
  startConnectForUser,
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
  closeStaleCalls,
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
  getCallLogs,
  getCallLogsFilterOptions,
  bulkDownloadRecordings,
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
  getCallTimeline,
  updateCallResult,
  // exposed for unit tests
  _internals: { toLocalNumber, toE164, toApiError, redirectUri, mapResult, customerFromRows, audioExtension, isPublicUrl },
};
