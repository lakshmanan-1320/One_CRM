/**
 * src/modules/calling/services/callingAdmin.service.js
 *
 * Super Admin calling administration: TCN Accounts, Caller Lines,
 * Tenant User Softphone configurations, Lead Drip auto-dialer settings,
 * and Workspace Calling enablement.
 */

const ApiError = require('../../../common/errors/ApiError');
const masterDb = require('../../../infrastructure/masterDb');
const callingRepository = require('../calling.repository');
const { resolveById } = require('../../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../../infrastructure/tenant/TenantConnectionManager');
const {
  CALLING_FEATURE,
  DEFAULTS,
  STATUS_MESSAGES,
  encrypt,
  decrypt,
  appCallbackUrl,
  redirectUri,
  webhookUrls,
  isEntitled,
  requireTenant,
  toConfigView,
  toAccountView,
  toLineView,
  describeAgents,
  refreshSetupStatus,
} = require('./callingCommon');
const { startConnect } = require('./callingAuth.service');

// ── Super Admin Setup ────────────────────────────────────────────────────────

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

async function getUserAccess(pool, auth) {
  if (auth.panel === 'client_admin') return { view: true, call: true };
  const actions = await callingRepository.findUserCallActions(pool, auth.userId);
  return { view: actions.has('view') || actions.has('create'), call: actions.has('create') };
}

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

module.exports = {
  listTenants,
  getTenantSetup,
  addAccount,
  updateAccount,
  deleteAccount,
  setDefaultAccount,
  getAccountSecrets,
  saveConfig,
  setPaused,
  removeConfig,
  addLine,
  updateLine,
  setDefaultLine,
  removeLine,
  listTenantUsersWithSoftphone,
  getUserSoftphoneAccounts,
  saveUserSoftphoneAccounts,
  startConnectForUser,
  getUserAccess,
  getStatus,
  getIntegrationCard,
  activate,
  deactivate,
  listTeam,
  saveDialerSettings,
};

