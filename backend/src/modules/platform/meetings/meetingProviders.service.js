const crypto = require('crypto');
const masterDb = require('../../../infrastructure/masterDb');

const PROVIDERS = {
  google_meet: { name: 'Google Meet', callback: 'google-meet', clientEnv: 'GOOGLE_MEET_CLIENT_ID', secretEnv: 'GOOGLE_MEET_CLIENT_SECRET', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scopes: ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'], api: 'https://www.googleapis.com/calendar/v3' },
  zoho_meeting: { name: 'Zoho Meeting', callback: 'zoho-meeting', clientEnv: 'ZOHO_MEETING_CLIENT_ID', secretEnv: 'ZOHO_MEETING_CLIENT_SECRET', auth: `${process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com'}/oauth/v2/auth`, token: `${process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com'}/oauth/v2/token`, scopes: ['ZohoMeeting.meeting.READ', 'ZohoMeeting.meeting.CREATE', 'ZohoMeeting.meeting.UPDATE', 'ZohoMeeting.manageOrg.READ'], api: 'https://meeting.zoho.com/api/v2' },
  microsoft_teams: { name: 'Outlook / Microsoft Teams', callback: 'outlook', clientEnv: 'OUTLOOK_CLIENT_ID', secretEnv: 'OUTLOOK_CLIENT_SECRET', auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', scopes: ['openid', 'profile', 'email', 'offline_access', 'User.Read', 'Calendars.ReadWrite'], api: 'https://graph.microsoft.com/v1.0' },
};
const ALIASES = { google: 'google_meet', google_meet: 'google_meet', zoho: 'zoho_meeting', zoho_meeting: 'zoho_meeting', outlook: 'microsoft_teams', microsoft_teams: 'microsoft_teams' };
const PROVIDER_CODES = { google_meet: 'comm_meeting_google_meet', zoho_meeting: 'comm_meeting_zoho', microsoft_teams: 'comm_meeting_teams' };
const PROVIDER_BY_CODE = Object.fromEntries(Object.entries(PROVIDER_CODES).map(([key, value]) => [value, key]));
let permissionIssueSchemaReady;

function isAdminManagedIntegrationIssue(code, message = '') {
  const normalized = String(code || '').toUpperCase();
  if (isWorkspaceReconnectIssue(normalized)) return false;
  return ['ZOHO_OAUTH_CLIENT_ERROR', 'ZOHO_PROVIDER_ERROR', 'ZOHO_TOKEN_RESPONSE_INVALID', 'PROVIDER_PERMISSION_UPDATE_REQUIRED']
    .includes(normalized) || /invalid_client|invalid_scope|client.?secret|client.?id|redirect.?uri|oauth app|scope.{0,20}(missing|required|denied)/i.test(String(message || ''));
}
function isWorkspaceReconnectIssue(code) {
  return ['ZOHO_INVALID_OAUTH_TOKEN', 'ZOHO_TOKEN_REFRESH_INVALID'].includes(String(code || '').toUpperCase());
}

async function ensurePermissionIssueSchema() {
  if (!permissionIssueSchemaReady) {
    permissionIssueSchemaReady = (async () => {
      await masterDb.query(`ALTER TABLE public.meeting_provider_connections
      ADD COLUMN IF NOT EXISTS permission_issue TEXT,
      ADD COLUMN IF NOT EXISTS permission_issue_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS accounts_server TEXT`);
      await masterDb.query(`ALTER TABLE public.meeting_provider_app_configs
        ADD COLUMN IF NOT EXISTS accounts_server TEXT`);
      await masterDb.query(`ALTER TABLE public.meeting_provider_oauth_states
        ADD COLUMN IF NOT EXISTS return_origin TEXT`);
      await masterDb.query(`CREATE TABLE IF NOT EXISTS public.meeting_provider_integration_issues (
        provider TEXT NOT NULL CHECK (provider IN ('google_meet', 'zoho_meeting', 'microsoft_teams')),
        tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
        issue_code TEXT NOT NULL,
        issue_message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (provider, tenant_id)
      )`);
    })().catch((error) => {
      permissionIssueSchemaReady = null;
      throw error;
    });
  }
  await permissionIssueSchemaReady;
}

function normalizeProvider(value) {
  const key = ALIASES[String(value || '').toLowerCase()];
  if (!key) { const error = new Error('Meeting provider is not supported.'); error.status = 404; throw error; }
  return key;
}
function zohoAccountsServer(value) {
  const fallback = String(process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com').replace(/\/+$/, '');
  try {
    const url = new URL(String(value || fallback));
    const allowed = /^accounts\.zoho\.(com|eu|in|com\.au|jp|sa|uk|com\.cn)$/.test(url.hostname) || url.hostname === 'accounts.zohocloud.ca';
    return url.protocol === 'https:' && allowed ? url.origin : fallback;
  } catch { return fallback; }
}
function zohoMeetingDomainFromAccountsServer(value) {
  const accountsServer = zohoAccountsServer(value);
  const hostname = new URL(accountsServer).hostname;
  const domains = {
    'accounts.zoho.com': 'https://meeting.zoho.com',
    'accounts.zoho.com.au': 'https://meeting.zoho.com.au',
    'accounts.zoho.eu': 'https://meeting.zoho.eu',
    'accounts.zoho.in': 'https://meeting.zoho.in',
    'accounts.zoho.com.cn': 'https://meeting.zoho.com.cn',
    'accounts.zoho.jp': 'https://meeting.zoho.jp',
    'accounts.zohocloud.ca': 'https://meeting.zohocloud.ca',
    'accounts.zoho.sa': 'https://meeting.zoho.sa',
  };
  return domains[hostname] || null;
}
function zohoMeetingDomain(apiDomain) {
  const host = String(apiDomain || '').match(/^https:\/\/(?:www\.)?(?:zohoapis|api)\.zoho\.([a-z.]+)$/i);
  return host ? `https://meeting.zoho.${host[1]}` : 'https://meeting.zoho.com';
}
function zohoAccountsServerFromMeetingDomain(meetingDomain) {
  try {
    const hostname = new URL(meetingDomain).hostname;
    if (hostname === 'meeting.zohocloud.ca') return 'https://accounts.zohocloud.ca';
    if (hostname.startsWith('meeting.zoho.')) return `https://accounts.${hostname.slice('meeting.'.length)}`;
  } catch { /* Use configured data center if a legacy connection has no regional API domain. */ }
  return zohoAccountsServer();
}
function tokenLifetimeSeconds(provider, token) {
  if (provider === 'zoho_meeting') {
    const expiresInSeconds = Number(token.expires_in_sec);
    const expiresIn = Number(token.expires_in);
    // Zoho products differ: Meeting may return expires_in_sec, while other
    // Accounts responses return expires_in in either seconds or milliseconds.
    const seconds = expiresInSeconds > 0
      ? expiresInSeconds
      : expiresIn > 0
        ? (expiresIn >= 100_000 ? expiresIn / 1000 : expiresIn)
        : 3600;
    return Math.max(30, Math.floor(seconds - Math.min(60, seconds * 0.1)));
  }
  return Math.max(60, Number(token.expires_in || 3600) - 60);
}
function encryptionKey() {
  const value = process.env.INTEGRATION_ENCRYPTION_KEY || '';
  const key = /^[a-f\d]{64}$/i.test(value) ? Buffer.from(value, 'hex') : Buffer.from(value, 'base64');
  if (key.length !== 32) { const error = new Error('INTEGRATION_ENCRYPTION_KEY must be a 32-byte base64 or 64-character hex key.'); error.status = 503; throw error; }
  return key;
}
function encrypt(value) {
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}
function decrypt(value) {
  const [version, iv, tag, data] = String(value || '').split('.');
  if (version !== 'v1') throw new Error('Stored meeting provider credentials could not be decrypted.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64')); decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
function callbackUri(value) {
  const provider = normalizeProvider(value);
  let base = (process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
  if (provider === 'microsoft_teams') {
    try {
      const url = new URL(base);
      if (url.protocol === 'http:' && ['127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
        url.hostname = 'localhost';
        base = url.origin;
      }
    } catch { /* Preserve the configured URL so invalid settings remain visible. */ }
  }
  return `${base}/api/platform/meetings/providers/${PROVIDERS[provider].callback}/callback`;
}
function clientConfig(provider, row) {
  const definition = PROVIDERS[provider];
  return { clientId: row?.client_id || process.env[definition.clientEnv] || '', secret: row?.client_secret_encrypted ? decrypt(row.client_secret_encrypted) : process.env[definition.secretEnv] || '', source: row?.client_id ? 'database' : 'environment', accountsServer: provider === 'zoho_meeting' ? zohoAccountsServer(row?.accounts_server) : null };
}
async function readResponse(response, provider) {
  const body = await response.json().catch(() => ({}));
  const zohoError = typeof body.error === 'string' ? body.error : body.error?.code || body.code;
  const zohoErrorMessage = typeof body.error === 'object' ? body.error?.message : body.error_description || body.message;
  if (provider === 'zoho_meeting' && (Number(zohoError) === 2000 || /invalid[_\s]+oauth[_\s]+token/i.test(JSON.stringify(body)))) {
    const error = new Error('Zoho Meeting authorization is no longer valid. Reconnect Zoho Meeting in Workspace Settings → Integrations.');
    error.adminMessage = 'Zoho Meeting returned code 2000 (invalid OAuth token). Check that the workspace Accounts server, token exchange server, and Meeting API data center match. Then verify Meeting scopes and reconnect.';
    error.status = 401; error.code = 'ZOHO_INVALID_OAUTH_TOKEN';
    throw error;
  }
  if (provider === 'zoho_meeting' && ['invalid_client', 'invalid_client_secret', 'invalid_code', 'invalid_scope', 'invalid_redirect_uri'].includes(String(zohoError || '').toLowerCase())) {
    const error = new Error('Zoho Meeting could not connect. Contact your Super Admin.');
    error.adminMessage = `Zoho OAuth returned ${zohoError}${zohoErrorMessage ? `: ${zohoErrorMessage}` : ''}. Check the Zoho Client ID/Secret, registered callback URL, requested scopes, and data center.`;
    error.status = 401; error.code = 'ZOHO_OAUTH_CLIENT_ERROR';
    throw error;
  }
  if (provider === 'zoho_meeting' && body.error) {
    const error = new Error('Zoho Meeting could not connect. Contact your Super Admin.');
    error.adminMessage = `Zoho returned an OAuth/API error${zohoError ? ` (${zohoError})` : ''}${zohoErrorMessage ? `: ${zohoErrorMessage}` : ''}. Check the Zoho OAuth configuration, account region, and granted Meeting scopes.`;
    error.status = response.status >= 400 ? response.status : 502; error.code = 'ZOHO_PROVIDER_ERROR';
    throw error;
  }
  if (!response.ok) {
    const serialized = JSON.stringify(body);
    if (provider === 'zoho_meeting' && /invalid_client|invalid_client_secret/i.test(serialized)) {
      const error = new Error('Zoho Meeting could not connect. Contact your Super Admin.');
      error.adminMessage = 'Zoho OAuth rejected the Client ID or Client Secret. Check the credential pair, app data center, Multi-DC configuration, and registered callback URL.';
      error.status = 401; error.code = 'ZOHO_OAUTH_CLIENT_ERROR';
      throw error;
    }
    if (provider === 'google_meet' && (serialized.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') || serialized.includes('insufficientPermissions') || /insufficient authentication scopes/i.test(serialized))) {
      const error = new Error('Google Calendar permissions need to be updated. Contact your Super Admin.');
      error.status = 403; error.code = 'PROVIDER_PERMISSION_UPDATE_REQUIRED';
      throw error;
    }
    const message = body.error_description || body.message || body.error || `The ${PROVIDERS[provider].name} request failed (${response.status}).`;
    const error = new Error(typeof message === 'string' ? message : JSON.stringify(message)); error.status = response.status === 401 ? 401 : 502; throw error;
  }
  return body;
}
async function getApp(provider) {
  if (provider === 'zoho_meeting') await ensurePermissionIssueSchema();
  const { rows } = await masterDb.query('SELECT client_id, client_secret_encrypted, accounts_server FROM public.meeting_provider_app_configs WHERE provider=$1', [provider]);
  return rows[0] || null;
}
async function status(value) {
  const provider = normalizeProvider(value);
  const row = await getApp(provider); const app = clientConfig(provider, row);
  return { provider, name: PROVIDERS[provider].name, configured: Boolean(app.clientId && app.secret), clientId: app.clientId, clientSecretConfigured: Boolean(app.secret), credentialSource: app.source, accountsServer: app.accountsServer, redirectUri: callbackUri(provider) };
}
async function saveConfig(value, platformUserId, req) {
  const provider = normalizeProvider(value.provider); const current = await getApp(provider); const definition = PROVIDERS[provider];
  const clientId = String(value.clientId || '').trim() || current?.client_id || process.env[definition.clientEnv] || '';
  const secret = String(value.clientSecret || '').trim();
  const storedSecret = secret ? encrypt(secret) : current?.client_secret_encrypted || (process.env[definition.secretEnv] ? encrypt(process.env[definition.secretEnv]) : null);
  if (!clientId || !storedSecret) { const error = new Error(`Enter the ${PROVIDERS[provider].name} Client ID and Client Secret.`); error.status = 400; throw error; }
  const accountsServer = provider === 'zoho_meeting'
    ? zohoAccountsServer(value.accountsServer || current?.accounts_server) : null;
  if (provider === 'zoho_meeting') await ensurePermissionIssueSchema();
  await masterDb.query(`INSERT INTO public.meeting_provider_app_configs AS appcfg(provider,client_id,client_secret_encrypted,accounts_server,updated_by)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(provider) DO UPDATE SET client_id=EXCLUDED.client_id,
    client_secret_encrypted=EXCLUDED.client_secret_encrypted,accounts_server=COALESCE(EXCLUDED.accounts_server,appcfg.accounts_server),updated_by=EXCLUDED.updated_by,updated_at=NOW()`, [provider, clientId, storedSecret, accountsServer, platformUserId]);
  const redirectUri = callbackUri(provider);
  return { ...(await status(provider)), redirectUri, credentialsChanged: !current || current.client_id !== clientId || Boolean(secret) };
}
async function assertEntitled(tenantId, provider) {
  const code = PROVIDER_CODES[provider];
  const { rows } = await masterDb.query(`SELECT md.code FROM public.module_definitions md JOIN public.tenant_features tf
    ON (tf.module_id=md.id OR tf.feature_code=md.code) WHERE tf.tenant_id=$1 AND tf.enabled=true AND md.active=true`, [tenantId]);
  const enabled = new Set(rows.map((row) => row.code));
  if (!enabled.has(code) || !enabled.has('comm_meetings')) { const error = new Error('This meeting provider is not enabled for your workspace. Contact your administrator.'); error.status = 403; error.code = 'MEETING_PROVIDER_NOT_ENTITLED'; throw error; }
}
async function startAuthorization(providerValue, tenantId, userId, requestedOrigin = '') {
  const provider = normalizeProvider(providerValue); const definition = PROVIDERS[provider];
  const app = clientConfig(provider, await getApp(provider));
  if (!app.clientId || !app.secret) { const error = new Error(`${definition.name} has not been configured by your Super Admin.`); error.status = 400; throw error; }
  const state = crypto.randomBytes(32).toString('hex'); const hash = crypto.createHash('sha256').update(state).digest('hex');
  let returnOrigin = null;
  if (tenantId && requestedOrigin) {
    try {
      const parsedOrigin = new URL(requestedOrigin);
      const { rows: domains } = await masterDb.query(`SELECT domain FROM public.tenant_domains
        WHERE tenant_id=$1 AND domain_status='active'`, [tenantId]);
      const allowedHosts = new Set(domains.map((row) => String(row.domain || '').toLowerCase().replace(/:\d+$/, '')));
      const configuredOrigin = process.env.FRONTEND_APP_URL || process.env.FRONTEND_URL;
      if (configuredOrigin) allowedHosts.add(new URL(configuredOrigin).hostname.toLowerCase());
      if (['https:', 'http:'].includes(parsedOrigin.protocol) && allowedHosts.has(parsedOrigin.hostname.toLowerCase())) {
        returnOrigin = parsedOrigin.origin;
      }
    } catch { /* An unrecognized Origin falls back to the configured tenant domain. */ }
  }
  await masterDb.query('DELETE FROM public.meeting_provider_oauth_states WHERE expires_at<NOW()');
  await masterDb.query(`INSERT INTO public.meeting_provider_oauth_states(state_hash,provider,tenant_id,user_id,expires_at,return_origin)
    VALUES($1,$2,$3,$4,NOW()+INTERVAL '10 minutes',$5)`, [hash, provider, tenantId, userId || null, returnOrigin]);
  const authUrl = provider === 'zoho_meeting' ? `${zohoAccountsServer(app.accountsServer)}/oauth/v2/auth` : definition.auth;
  const url = new URL(authUrl);
  url.searchParams.set('response_type', 'code'); url.searchParams.set('client_id', app.clientId); url.searchParams.set('redirect_uri', callbackUri(provider));
  url.searchParams.set('scope', definition.scopes.join(provider === 'zoho_meeting' ? ',' : ' ')); url.searchParams.set('state', state);
  if (provider === 'google_meet') { url.searchParams.set('access_type', 'offline'); url.searchParams.set('prompt', 'consent'); url.searchParams.set('include_granted_scopes', 'true'); }
  if (provider === 'zoho_meeting') { url.searchParams.set('access_type', 'offline'); url.searchParams.set('prompt', 'consent'); }
  if (provider === 'microsoft_teams') url.searchParams.set('response_mode', 'query');
  return url.toString();
}
async function exchangeCode(provider, code, accountsServer) {
  const app = clientConfig(provider, await getApp(provider)); const definition = PROVIDERS[provider];
  const tokenUrl = provider === 'zoho_meeting' ? `${zohoAccountsServer(accountsServer || app.accountsServer)}/oauth/v2/token` : definition.token;
  const token = await readResponse(await fetch(tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: app.clientId, client_secret: app.secret, redirect_uri: callbackUri(provider) }) }), provider);
  if (provider === 'zoho_meeting' && !token.access_token) {
    const error = new Error('Zoho Meeting could not connect. Contact your Super Admin.');
    error.adminMessage = 'Zoho token endpoint returned a successful HTTP status without an access token. Check the OAuth client response, data center, and configured credentials.';
    error.status = 502; error.code = 'ZOHO_TOKEN_RESPONSE_INVALID';
    throw error;
  }
  return token;
}
async function graphRequest(provider, accessToken, url, options = {}) {
  const { tenantId, ...requestOptions } = options;
  try {
    return await readResponse(await fetch(url, { ...requestOptions, headers: { Authorization: `Bearer ${accessToken}`, ...(requestOptions.body ? { 'Content-Type': 'application/json' } : {}), ...requestOptions.headers } }), provider);
  } catch (error) {
    if (provider === 'google_meet' && tenantId && error.code === 'PROVIDER_PERMISSION_UPDATE_REQUIRED') {
      await ensurePermissionIssueSchema();
      await masterDb.query(`UPDATE public.meeting_provider_connections SET permission_issue=$3, permission_issue_at=NOW(), updated_at=NOW()
        WHERE provider=$1 AND tenant_id=$2`, [provider, tenantId, error.message]);
    }
    throw error;
  }
}
async function finishAuthorization({ provider: value, state, code, oauthError, accountsServer }) {
  const provider = normalizeProvider(value);
  if (!state) { const error = new Error('OAuth state is missing or expired.'); error.status = 400; throw error; }
  const hash = crypto.createHash('sha256').update(state).digest('hex');
  const { rows } = await masterDb.query(`DELETE FROM public.meeting_provider_oauth_states WHERE provider=$1 AND state_hash=$2 AND expires_at>NOW() RETURNING tenant_id,return_origin`, [provider, hash]);
  if (!rows.length) { const error = new Error('OAuth state is invalid or expired. Start Connect again.'); error.status = 400; throw error; }
  if (oauthError) return { tenantId: rows[0].tenant_id, returnOrigin: rows[0].return_origin, error: 'Provider authorization was cancelled or denied.' };
  if (!code) { const error = new Error('Provider did not return an authorization code.'); error.status = 400; throw error; }
  const providerApp = provider === 'zoho_meeting' ? clientConfig(provider, await getApp(provider)) : null;
  const configuredZohoAccountsServer = provider === 'zoho_meeting'
    ? zohoAccountsServer(accountsServer || providerApp.accountsServer) : null;
  const token = await exchangeCode(provider, code, accountsServer); const accessToken = token.access_token;
  let profile = {}; let apiDomain = null;
  if (provider === 'google_meet') profile = await readResponse(await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } }), provider);
  if (provider === 'zoho_meeting') {
    // Zoho's token api_domain may be a generic Zoho API host. Prefer the
    // Accounts data center used for authorization so Meeting requests stay in
    // the same region as the OAuth grant.
    const resolvedAccountsServer = configuredZohoAccountsServer;
    apiDomain = (resolvedAccountsServer ? zohoMeetingDomainFromAccountsServer(resolvedAccountsServer) : null) || zohoMeetingDomain(token.api_domain);
    let user;
    try {
      user = await readResponse(await fetch(`${apiDomain}/api/v2/user.json`, { headers: { Authorization: `Zoho-oauthtoken ${accessToken}`, 'X-ZSOURCE': 'Unified CRM' } }), provider);
    } catch (error) {
      if (error.code === 'ZOHO_INVALID_OAUTH_TOKEN') {
        const tokenServer = resolvedAccountsServer || zohoAccountsServerFromMeetingDomain(apiDomain);
        error.adminMessage = `${error.adminMessage} This attempt used Accounts ${new URL(tokenServer).host} and Meeting API ${new URL(apiDomain).host}. Confirm these match the Zoho OAuth app and the client's data center.`;
      }
      throw error;
    }
    profile = user.userDetails || {}; profile.accountId = profile.zsoid; profile.email = profile.primaryEmail;
  }
  if (provider === 'microsoft_teams') profile = await graphRequest(provider, accessToken, `${PROVIDERS[provider].api}/me?$select=id,displayName,mail,userPrincipalName`);
  const refreshToken = token.refresh_token;
  if (!refreshToken) { const error = new Error(`${PROVIDERS[provider].name} did not return a refresh token. Reconnect and approve offline access.`); error.status = 502; throw error; }
  const tenantId = rows[0].tenant_id;
  const resolvedAccountsServer = provider === 'zoho_meeting'
    ? (configuredZohoAccountsServer || zohoAccountsServerFromMeetingDomain(apiDomain)) : null;
  if (provider === 'zoho_meeting') await ensurePermissionIssueSchema();
  await masterDb.query(`INSERT INTO public.meeting_provider_connections(provider,tenant_id,account_id,account_email,api_domain,accounts_server,
    access_token_encrypted,refresh_token_encrypted,token_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,NOW()+($9::text||' seconds')::interval)
    ON CONFLICT(provider,tenant_id) DO UPDATE SET account_id=EXCLUDED.account_id,account_email=EXCLUDED.account_email,
    api_domain=EXCLUDED.api_domain,accounts_server=EXCLUDED.accounts_server,access_token_encrypted=EXCLUDED.access_token_encrypted,
    refresh_token_encrypted=EXCLUDED.refresh_token_encrypted,token_expires_at=EXCLUDED.token_expires_at,permission_issue=NULL,permission_issue_at=NULL,connected_at=NOW(),updated_at=NOW()`,
  // Zoho Meeting paths require the organization id (zsoid), not the user id
  // (zuid). Prefer Zoho's explicit accountId mapping before the user id.
  [provider, tenantId, String(profile.accountId || profile.id || profile.zuid || ''), profile.email || profile.userPrincipalName || null, apiDomain, resolvedAccountsServer,
    encrypt(accessToken), encrypt(refreshToken), tokenLifetimeSeconds(provider, token)]);
  return { tenantId, returnOrigin: rows[0].return_origin, connected: true };
}
async function getConnection(providerValue, tenantId, forceRefresh = false) {
  const provider = normalizeProvider(providerValue);
  const { rows } = await masterDb.query(`SELECT * FROM public.meeting_provider_connections WHERE provider=$1 AND tenant_id=$2`, [provider, tenantId]);
  if (!rows.length) { const error = new Error(`Connect ${PROVIDERS[provider].name} from Workspace Settings → Integrations first.`); error.status = 409; throw error; }
  const row = rows[0];
  if (forceRefresh || new Date(row.token_expires_at).getTime() <= Date.now() + 60_000) {
    const app = clientConfig(provider, await getApp(provider)); const definition = PROVIDERS[provider];
    const refreshUrl = provider === 'zoho_meeting' ? `${zohoAccountsServer(row.accounts_server || zohoAccountsServerFromMeetingDomain(row.api_domain) || app.accountsServer)}/oauth/v2/token` : definition.token;
    let refresh;
    try {
      refresh = await readResponse(await fetch(refreshUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: decrypt(row.refresh_token_encrypted), client_id: app.clientId, client_secret: app.secret }) }), provider);
    } catch (error) {
      if (provider === 'zoho_meeting') {
        error.adminMessage = `${error.adminMessage || error.message} Token refresh used Accounts ${new URL(refreshUrl).host}; saved Meeting API is ${new URL(row.api_domain || definition.api).host}. Confirm the Zoho app secret and workspace data center match, and reconnect the workspace account.`;
        await recordIntegrationIssue(provider, tenantId, error);
      }
      throw error;
    }
    if (provider === 'zoho_meeting' && !refresh.access_token) {
      const error = new Error('Zoho Meeting authorization has expired. Reconnect Zoho Meeting in Workspace Settings → Integrations.');
      error.adminMessage = 'Zoho token refresh returned no access token. Check whether the refresh token was revoked and whether its saved data center matches the OAuth client.';
      error.status = 401; error.code = 'ZOHO_TOKEN_REFRESH_INVALID';
      throw error;
    }
    await masterDb.query(`UPDATE public.meeting_provider_connections SET access_token_encrypted=$3,refresh_token_encrypted=$4,
      token_expires_at=NOW()+($5::text||' seconds')::interval,updated_at=NOW() WHERE provider=$1 AND tenant_id=$2`,
    [provider, tenantId, encrypt(refresh.access_token), encrypt(refresh.refresh_token || decrypt(row.refresh_token_encrypted)), tokenLifetimeSeconds(provider, refresh)]);
    row.access_token_encrypted = encrypt(refresh.access_token); row.refresh_token_encrypted = encrypt(refresh.refresh_token || decrypt(row.refresh_token_encrypted));
  }
  return { provider, row, accessToken: decrypt(row.access_token_encrypted) };
}
async function zohoMeetingRequest(tenantId, connection, url, options = {}) {
  const send = (accessToken) => fetch(url, { ...options, headers: { ...(options.headers || {}), Authorization: `Zoho-oauthtoken ${accessToken}`, 'X-ZSOURCE': 'Unified CRM' } });
  const requestTarget = (() => {
    try { return `${String(options.method || 'GET').toUpperCase()} ${new URL(url).pathname}`; }
    catch { return String(options.method || 'GET').toUpperCase(); }
  })();
  try {
    const result = await readResponse(await send(connection.accessToken), 'zoho_meeting');
    await clearIntegrationIssue('zoho_meeting', tenantId);
    return result;
  } catch (error) {
    if (error.code !== 'ZOHO_INVALID_OAUTH_TOKEN') {
      const apiHost = (() => { try { return new URL(url).host; } catch { return 'unknown'; } })();
      const accountsHost = (() => { try { return new URL(connection.row.accounts_server || zohoAccountsServerFromMeetingDomain(connection.row.api_domain)).host; } catch { return 'unknown'; } })();
      error.adminMessage = `${error.adminMessage || error.message} Request used Accounts ${accountsHost} and Meeting API ${apiHost}. Check the shared Zoho Client Secret, granted Meeting scopes, and workspace data center.`;
      await recordIntegrationIssue('zoho_meeting', tenantId, error);
      throw error;
    }
    try {
      const refreshed = await getConnection('zoho_meeting', tenantId, true);
      const result = await readResponse(await send(refreshed.accessToken), 'zoho_meeting');
      await clearIntegrationIssue('zoho_meeting', tenantId);
      return result;
    } catch (refreshError) {
      if (refreshError.code === 'ZOHO_INVALID_OAUTH_TOKEN') {
        const apiHost = (() => { try { return new URL(url).host; } catch { return 'unknown'; } })();
        const accountsHost = (() => { try { return new URL(connection.row.accounts_server || zohoAccountsServerFromMeetingDomain(connection.row.api_domain)).host; } catch { return 'unknown'; } })();
        refreshError.message = 'Zoho Meeting rejected the renewed authorization. Ask your Super Admin to check the Zoho OAuth app, region, and Meeting API configuration; reconnecting again is unlikely to help until that is corrected.';
        refreshError.adminMessage = `${refreshError.adminMessage} Failed request: ${requestTarget}. Saved connection uses Accounts ${accountsHost} and Meeting API ${apiHost}. Verify the workspace account's Zoho data center, OAuth app region, and granted Meeting scopes.`;
        await recordIntegrationIssue('zoho_meeting', tenantId, refreshError);
      }
      throw refreshError;
    }
  }
}
async function resolveZohoOrganization(tenantId, row, accessToken) {
  const data = await zohoMeetingRequest(tenantId, { row, accessToken }, `${row.api_domain || PROVIDERS.zoho_meeting.api}/api/v2/user.json`);
  const user = data.userDetails || {};
  const zsoid = String(user.zsoid || row.account_id || '');
  if (!zsoid) {
    const error = new Error('Zoho Meeting did not return an organization ID for this account.');
    error.status = 502; error.code = 'ZOHO_MEETING_ORGANIZATION_ID_MISSING'; throw error;
  }
  if (String(row.account_id || '') !== zsoid) {
    await masterDb.query(`UPDATE public.meeting_provider_connections SET account_id=$2,updated_at=NOW()
      WHERE provider='zoho_meeting' AND tenant_id=$1`, [tenantId, zsoid]);
    row.account_id = zsoid;
  }
  return { user, zsoid };
}
async function getTenantStatus(value, tenantId) {
  const provider = normalizeProvider(value); const [app, connection] = await Promise.all([
    status(provider), masterDb.query('SELECT account_id,account_email,connected_at FROM public.meeting_provider_connections WHERE provider=$1 AND tenant_id=$2', [provider, tenantId]),
  ]);
  let connectionIssue = null;
  if (provider === 'zoho_meeting') {
    const issue = await masterDb.query(`SELECT issue_code, issue_message, updated_at
      FROM public.meeting_provider_integration_issues WHERE provider=$1 AND tenant_id=$2`, [provider, tenantId]);
    if (issue.rows[0] && isWorkspaceReconnectIssue(issue.rows[0].issue_code)) {
      const message = issue.rows[0].issue_code === 'ZOHO_INVALID_OAUTH_TOKEN'
        ? 'Zoho rejected the meeting request after reconnecting. Ask your Super Admin to verify the Zoho OAuth app’s India data center settings, client secret, and Meeting permissions before reconnecting again.'
        : 'Zoho Meeting authorization expired. Reconnect Zoho Meeting to restore meeting sync.';
      connectionIssue = { code: issue.rows[0].issue_code, message, occurredAt: issue.rows[0].updated_at };
    }
  }
  return { configured: app.configured, connected: connection.rowCount > 0, accountId: connection.rows[0]?.account_id || null,
    accountEmail: connection.rows[0]?.account_email || null, connectedAt: connection.rows[0]?.connected_at || null,
    connectionIssue };
}
async function getPermissionIssues(value) {
  const provider = normalizeProvider(value);
  await ensurePermissionIssueSchema();
  const { rows } = await masterDb.query(`SELECT tenant_id,account_email,'PROVIDER_PERMISSION_UPDATE_REQUIRED' AS issue_code,permission_issue AS message,permission_issue_at AS occurred_at
      FROM public.meeting_provider_connections WHERE provider=$1 AND permission_issue IS NOT NULL
    UNION ALL
    SELECT i.tenant_id,c.account_email,i.issue_code,i.issue_message AS message,i.updated_at AS occurred_at
      FROM public.meeting_provider_integration_issues i
      LEFT JOIN public.meeting_provider_connections c ON c.provider=i.provider AND c.tenant_id=i.tenant_id
      WHERE i.provider=$1
    ORDER BY occurred_at DESC`, [provider]);
  return rows.filter((row) => isAdminManagedIntegrationIssue(row.issue_code,row.message)
    // A repeatedly invalid workspace token can also indicate a shared OAuth
    // app/data-center mismatch. Surface the recorded API diagnostics to the
    // platform admin instead of hiding every invalid-token issue as user-only.
    || (provider === 'zoho_meeting' && isWorkspaceReconnectIssue(row.issue_code))).map((row) => ({ tenantId: row.tenant_id, accountEmail: row.account_email,
    message: row.message, occurredAt: row.occurred_at }));
}
async function recordIntegrationIssue(providerValue, tenantId, error) {
  const provider = normalizeProvider(providerValue);
  if (!tenantId || !error) return;
  await ensurePermissionIssueSchema();
  await masterDb.query(`INSERT INTO public.meeting_provider_integration_issues(provider,tenant_id,issue_code,issue_message)
    VALUES($1,$2,$3,$4) ON CONFLICT(provider,tenant_id) DO UPDATE SET issue_code=EXCLUDED.issue_code,
    issue_message=EXCLUDED.issue_message,updated_at=NOW()`,
  [provider, tenantId, error.code || 'PROVIDER_CONNECTION_ERROR', error.adminMessage || error.message || 'Provider authorization failed.']);
}
async function clearIntegrationIssue(providerValue, tenantId) {
  const provider = normalizeProvider(providerValue);
  await ensurePermissionIssueSchema();
  await masterDb.query('DELETE FROM public.meeting_provider_integration_issues WHERE provider=$1 AND tenant_id=$2', [provider, tenantId]);
}
async function disconnectTenant(value, tenantId) {
  const provider = normalizeProvider(value); await masterDb.query('DELETE FROM public.meeting_provider_connections WHERE provider=$1 AND tenant_id=$2', [provider, tenantId]);
}
function durationMinutes(input) {
  const title = String(input.topic || '').trim(); const start = zonedStartTime(input.startTime, input.timezone || 'UTC'); const duration = Number(input.duration);
  if (!title || Number.isNaN(start.getTime()) || !Number.isInteger(duration) || duration < 1 || duration > 1440) { const error = new Error('Enter a meeting title, valid start time, and duration from 1 to 1440 minutes.'); error.status = 400; throw error; }
  return { title, start, end: new Date(start.getTime() + duration * 60_000), duration };
}
function zohoMeetingStartTime(value, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || 'Asia/Kolkata', month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  // Zoho expects "Oct 30, 2026 06:18 PM" (no comma between year and time).
  return `${fields.month} ${fields.day}, ${fields.year} ${fields.hour}:${fields.minute} ${fields.dayPeriod}`;
}
function zonedStartTime(value, timezone) {
  const text = String(value || '');
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(text)) return new Date(text);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return new Date(text);
  const [, year, month, day, hour, minute, second = '0'] = match;
  const wallClock = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  try {
    let instant = wallClock;
    for (let pass = 0; pass < 2; pass += 1) {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant));
      const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
      const represented = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second));
      instant += wallClock - represented;
    }
    return new Date(instant);
  } catch { const error = new Error('Enter a valid meeting timezone.'); error.status = 400; throw error; }
}
function normalizeMeeting(provider, raw) {
  if (provider === 'google_meet') return { id: raw.id, topic: raw.summary, start_time: raw.start?.dateTime, duration: Math.round((new Date(raw.end?.dateTime) - new Date(raw.start?.dateTime)) / 60000), join_url: raw.hangoutLink || raw.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri || raw.htmlLink, status: raw.status };
  if (provider === 'zoho_meeting') return { id: raw.meetingKey, topic: raw.topic, start_time: raw.startTime, duration: Math.round(Number(raw.duration || 0) / 60000), join_url: raw.joinLink, status: raw.status || 'scheduled' };
  return { id: raw.id, topic: raw.subject, start_time: raw.start?.dateTime ? `${raw.start.dateTime}Z` : null, duration: Math.round((new Date(raw.end?.dateTime) - new Date(raw.start?.dateTime)) / 60000), join_url: raw.onlineMeeting?.joinUrl || null, event_url: raw.webLink || null, status: raw.isCancelled ? 'cancelled' : 'scheduled' };
}
async function listMeetings(value, tenantId) {
  const { provider, row, accessToken } = await getConnection(value, tenantId); const definition = PROVIDERS[provider]; let data;
  if (provider === 'google_meet') {
    const query = new URLSearchParams({ timeMin: new Date().toISOString(), maxResults: '100', singleEvents: 'true', orderBy: 'startTime' });
    data = await graphRequest(provider, accessToken, `${definition.api}/calendars/primary/events?${query}`, { tenantId }); return (data.items || []).map((item) => normalizeMeeting(provider, item));
  }
  if (provider === 'zoho_meeting') {
    const query = new URLSearchParams({ listtype: 'upcoming', index: '1', count: '100' });
    const { zsoid } = await resolveZohoOrganization(tenantId, row, accessToken);
    data = await zohoMeetingRequest(tenantId, { row, accessToken }, `${row.api_domain || definition.api}/api/v2/${encodeURIComponent(zsoid)}/sessions.json?${query}`);
    return (data.session || []).map((item) => normalizeMeeting(provider, item));
  }
  const query = new URLSearchParams({ '$filter': `start/dateTime ge '${new Date().toISOString()}'`, '$orderby': 'start/dateTime', '$top': '100', '$select': 'id,subject,start,end,onlineMeeting,webLink,isCancelled' });
  data = await graphRequest(provider, accessToken, `${definition.api}/me/events?${query}`, { headers: { Prefer: 'outlook.timezone="UTC"' } }); return (data.value || []).map((item) => normalizeMeeting(provider, item));
}
async function createMeeting(value, tenantId, input) {
  const { provider, row, accessToken } = await getConnection(value, tenantId); const { title, start, end, duration } = durationMinutes(input); const definition = PROVIDERS[provider]; let raw;
  if (provider === 'google_meet') {
    raw = await graphRequest(provider, accessToken, `${definition.api}/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all`, { tenantId, method: 'POST', body: JSON.stringify({ summary: title, description: String(input.agenda || ''), start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() }, conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } }, ...(input.attendeeEmail ? { attendees: [{ email: input.attendeeEmail }] } : {}) }) });
  } else if (provider === 'zoho_meeting') {
    const { user, zsoid } = await resolveZohoOrganization(tenantId, row, accessToken); const presenter = user.zuid;
    const startTime = zohoMeetingStartTime(start, input.timezone || 'Asia/Kolkata');
    const session = { topic: title, agenda: String(input.agenda || ''), presenter, startTime, duration: duration * 60_000, timezone: input.timezone || 'Asia/Kolkata', ...(input.attendeeEmail ? { participants: [{ email: input.attendeeEmail }] } : {}) };
    raw = await zohoMeetingRequest(tenantId, { row, accessToken }, `${row.api_domain || definition.api}/api/v2/${encodeURIComponent(zsoid)}/sessions.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session }) }); raw = raw.session || raw;
  } else {
    const calendar = await graphRequest(provider, accessToken, `${definition.api}/me/calendar?$select=allowedOnlineMeetingProviders,defaultOnlineMeetingProvider`);
    const providers = new Set(calendar.allowedOnlineMeetingProviders || []);
    const supportedProviders = ['teamsForBusiness', 'skypeForBusiness', 'skypeForConsumer'];
    // Outlook can report a configured default even when the allowed-provider
    // collection is empty (notably for some Outlook.com calendars). Honor that
    // explicit default first, then fall back to the providers list.
    const onlineMeetingProvider = [calendar.defaultOnlineMeetingProvider, ...supportedProviders.filter((item) => providers.has(item))]
      .find((item) => supportedProviders.includes(item));
    // When Graph reports a concrete provider, request it explicitly. For
    // Outlook.com calendars that report `unknown`, still request an online
    // meeting but omit the provider so Outlook can apply its own default.
    // Consumer calendars may provision a Teams join link this way even though
    // their Graph allowed-provider collection does not expose one.
    raw = await graphRequest(provider, accessToken, `${definition.api}/me/events`, { method: 'POST', headers: { Prefer: 'outlook.timezone="UTC"' }, body: JSON.stringify({ subject: title, body: { contentType: 'text', content: String(input.agenda || '') }, start: { dateTime: start.toISOString().replace('Z', ''), timeZone: 'UTC' }, end: { dateTime: end.toISOString().replace('Z', ''), timeZone: 'UTC' }, isOnlineMeeting: true, ...(onlineMeetingProvider ? { onlineMeetingProvider } : {}), ...(input.attendeeEmail ? { attendees: [{ emailAddress: { address: input.attendeeEmail }, type: 'required' }] } : {}) }) });
  }
  return normalizeMeeting(provider, raw);
}
async function updateMeeting(value, tenantId, meetingId, input) {
  const { provider, row, accessToken } = await getConnection(value, tenantId); const { title, start, end, duration } = durationMinutes(input); const definition = PROVIDERS[provider]; let raw;
  if (provider === 'google_meet') {
    raw = await graphRequest(provider, accessToken, `${definition.api}/calendars/primary/events/${encodeURIComponent(meetingId)}`, { tenantId, method: 'PATCH', body: JSON.stringify({ summary: title, description: String(input.agenda || ''), start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }) });
  } else if (provider === 'zoho_meeting') {
    const { user, zsoid } = await resolveZohoOrganization(tenantId, row, accessToken);
    const startTime = zohoMeetingStartTime(start, input.timezone || 'Asia/Kolkata');
    raw = await zohoMeetingRequest(tenantId, { row, accessToken }, `${row.api_domain || definition.api}/api/v2/${encodeURIComponent(zsoid)}/sessions/${encodeURIComponent(meetingId)}.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session: { topic: title, agenda: String(input.agenda || ''), presenter: user.zuid, startTime, duration: duration * 60_000, timezone: input.timezone || 'Asia/Kolkata', ...(input.attendeeEmail ? { participants: [{ email: input.attendeeEmail }], } : {}) } }) }); raw = raw.session || raw;
  } else {
    raw = await graphRequest(provider, accessToken, `${definition.api}/me/events/${encodeURIComponent(meetingId)}`, { method: 'PATCH', headers: { Prefer: 'outlook.timezone="UTC"' }, body: JSON.stringify({ subject: title, body: { contentType: 'text', content: String(input.agenda || '') }, start: { dateTime: start.toISOString().replace('Z', ''), timeZone: 'UTC' }, end: { dateTime: end.toISOString().replace('Z', ''), timeZone: 'UTC' } }) });
  }
  return normalizeMeeting(provider, raw);
}
module.exports = { PROVIDERS, PROVIDER_CODES, PROVIDER_BY_CODE, normalizeProvider, status, saveConfig, startAuthorization, finishAuthorization, getTenantStatus, getPermissionIssues, recordIntegrationIssue, clearIntegrationIssue, assertEntitled, disconnectTenant, listMeetings, createMeeting, updateMeeting, callbackUri, zonedStartTime };
