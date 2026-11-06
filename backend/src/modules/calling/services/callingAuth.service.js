/**
 * src/modules/calling/services/callingAuth.service.js
 *
 * TCN OAuth 2.0 authorization, token exchange, token refresh,
 * session context and authenticated TCN execution wrapper.
 */

const crypto = require('crypto');
const ApiError = require('../../../common/errors/ApiError');
const callingRepository = require('../calling.repository');
const tcn = require('../tcn.client');
const {
  STATUS_MESSAGES,
  encrypt,
  decrypt,
  appCallbackUrl,
  redirectUri,
  toApiError,
} = require('./callingCommon');
const callingNotification = require('./callingNotification.service');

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
      callingNotification.notifyProviderAlert(connection.tenant_id, {
        title: 'TCN Token Authentication Failed',
        message: `Agent line token rejected: ${err.message}`,
        errorDetail: err.message,
      }).catch((alertErr) => console.warn('[Calling] notifyProviderAlert warning:', alertErr.message));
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

module.exports = {
  safeReturnOrigin,
  startConnect,
  profileUrl,
  huntGroupFrom,
  finishConnect,
  disconnect,
  agentContext,
  accessToken,
  withTcn,
  sessionContext,
};

