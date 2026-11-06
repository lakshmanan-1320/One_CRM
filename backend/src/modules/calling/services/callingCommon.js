/**
 * src/modules/calling/services/callingCommon.js
 *
 * Shared constants, encryption, formatting, and tenant helpers
 * across calling services.
 */

const ApiError = require('../../../common/errors/ApiError');
const secretBox = require('../../../common/utils/secretBox');
const callingRepository = require('../calling.repository');
const { toE164, toLocalNumber, last10 } = require('../calling.utils');
const tcn = require('../tcn.client');
const { resolveById } = require('../../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../../infrastructure/tenant/TenantConnectionManager');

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

/** A call nobody has reported on for this long is closed as "not confirmed". */
const STALE_CALL_MINUTES = Number(process.env.CALL_STALE_MINUTES) || 10;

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

async function companyPool(tenantId) {
  return getTenantPool(tenantId, await resolveById(tenantId));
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

module.exports = {
  CALLING_FEATURE,
  PROVIDER_FEATURE,
  DEFAULTS,
  STATUS_MESSAGES,
  STALE_CALL_MINUTES,
  encrypt,
  decrypt,
  appCallbackUrl,
  redirectUri,
  publicApiBase,
  webhookUrls,
  toApiError,
  toE164,
  toLocalNumber,
  last10,
  isEntitled,
  requireTenant,
  companyPool,
  toConfigView,
  toAccountView,
  toLineView,
  describeAgents,
  refreshSetupStatus,
};

