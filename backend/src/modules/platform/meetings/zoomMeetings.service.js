const crypto = require('crypto');
const masterDb = require('../../../infrastructure/masterDb');

const CONFIG_KEY = 'default';
const TOKEN_URL = 'https://zoom.us/oauth/token';
const API_BASE = 'https://api.zoom.us/v2';
const REQUIRED_ZOOM_SCOPES = ['meeting:write:meeting', 'meeting:read:list_meetings', 'meeting:update:meeting', 'user:read:user'];

function getEncryptionKey() {
  const value = process.env.INTEGRATION_ENCRYPTION_KEY || '';
  let key;
  if (/^[a-f\d]{64}$/i.test(value)) key = Buffer.from(value, 'hex');
  else key = Buffer.from(value, 'base64');
  if (key.length !== 32) {
    const error = new Error('INTEGRATION_ENCRYPTION_KEY must be a 32-byte base64 or 64-character hex key.');
    error.status = 503;
    error.code = 'INTEGRATION_ENCRYPTION_KEY_MISSING';
    throw error;
  }
  return key;
}

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ciphertext.toString('base64')].join('.');
}

function decrypt(value) {
  const [version, ivValue, tagValue, ciphertextValue] = String(value || '').split('.');
  if (version !== 'v1' || !ivValue || !tagValue || !ciphertextValue) throw new Error('Stored Zoom credentials could not be decrypted.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), Buffer.from(ivValue, 'base64'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextValue, 'base64')), decipher.final()]).toString('utf8');
}

function getRedirectUri(req) {
  const explicitRedirectUri = String(process.env.ZOOM_REDIRECT_URI || '').trim();
  if (explicitRedirectUri) return explicitRedirectUri.replace(/\/$/, '');
  const configured = process.env.PUBLIC_API_URL;
  // Zoom only permits HTTP loopback redirects for PKCE/native clients. Use the
  // numeric loopback host so local Zoom OAuth validation can recognize it.
  const publicApiUrl = (configured || `http://127.0.0.1:${process.env.PORT || 5000}`).replace(/\/$/, '').replace(/^http:\/\/localhost(?=:|\/|$)/i, 'http://127.0.0.1');
  return `${publicApiUrl}/api/platform/meetings/zoom/callback`;
}

function getRegisteredRedirectUri(req) {
  return getRedirectUri(req).replace(/^(http:\/\/127\.0\.0\.1):\d+(\/)/i, '$1$2');
}

function safeProviderError(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  error.code = 'ZOOM_REQUEST_FAILED';
  return error;
}

function normalizeScopes(value) {
  return String(value || '').split(/[\s,]+/).map((scope) => scope.trim()).filter(Boolean);
}

async function readResponse(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const providerMessage = body.message || body.reason || '';
    const message = /does not contain scopes/i.test(providerMessage)
      ? 'Zoom meeting permissions need an update. Please contact your Super Admin.'
      : /invalid token/i.test(providerMessage)
        ? 'This Zoom connection has expired or was revoked. Reconnect Zoom from Workspace Settings → Integrations.'
      : providerMessage || 'Zoom request failed. Check the Zoom app scopes and connection.';
    throw safeProviderError(message, response.status === 401 ? 401 : 502);
  }
  return body;
}

async function getConfig() {
  const { rows } = await masterDb.query(
    `SELECT client_id, client_secret_encrypted, redirect_uri, pkce_enabled,
            local_public_client_id, production_client_id, production_client_secret_encrypted
     FROM platform_zoom_app_config WHERE config_key = $1`, [CONFIG_KEY]
  );
  return rows[0] || null;
}

function getOAuthMode() {
  const configured = String(process.env.ZOOM_OAUTH_MODE || '').toLowerCase();
  if (configured === 'public_pkce' || configured === 'confidential') return configured;
  return process.env.NODE_ENV === 'production' ? 'confidential' : 'public_pkce';
}

function getModeCredentials(config, mode = getOAuthMode()) {
  if (mode === 'confidential') {
    return { mode, clientId: config?.production_client_id || '', clientSecretEncrypted: config?.production_client_secret_encrypted || null };
  }
  return { mode: 'public_pkce', clientId: config?.local_public_client_id || '', clientSecretEncrypted: null };
}

async function getStatus(platformUserId, req) {
  const mode = getOAuthMode();
  const [config, connection] = await Promise.all([
    getConfig(),
    masterDb.query(
      `SELECT zoom_email, zoom_user_id, connected_at
       FROM platform_zoom_connections WHERE platform_user_id = $1 AND oauth_mode = $2`, [platformUserId, mode]
    ),
  ]);
  const activeCredentials = getModeCredentials(config, mode);
  return {
    configured: Boolean(activeCredentials.clientId && (activeCredentials.mode === 'public_pkce' || activeCredentials.clientSecretEncrypted)),
    oauthMode: activeCredentials.mode,
    localPublicClientId: config?.local_public_client_id || '',
    productionClientId: config?.production_client_id || '',
    productionClientSecretConfigured: Boolean(config?.production_client_secret_encrypted),
    redirectUri: getRedirectUri(req),
    registeredRedirectUri: getRegisteredRedirectUri(req),
    connected: connection.rowCount > 0,
    zoomEmail: connection.rows[0]?.zoom_email || null,
    zoomUserId: connection.rows[0]?.zoom_user_id || null,
    connectedAt: connection.rows[0]?.connected_at || null,
  };
}

async function getTenantScopeIssues() {
  const requiredScopes = REQUIRED_ZOOM_SCOPES.filter((scope) => scope !== 'user:read:user');
  const { rows } = await masterDb.query(
    `SELECT tenant_id, zoom_email, scopes
       FROM tenant_zoom_connections
      WHERE oauth_mode = $1
      ORDER BY connected_at DESC`, [getOAuthMode()]
  );
  return rows.map((row) => {
    const granted = Array.isArray(row.scopes) ? row.scopes : normalizeScopes(row.scopes);
    const missingScopes = requiredScopes.filter((scope) => !granted.includes(scope) && !granted.includes(`${scope}:admin`));
    return missingScopes.length ? { tenantId: row.tenant_id, accountEmail: row.zoom_email || null, missingScopes } : null;
  }).filter(Boolean);
}

async function saveConfig({ localPublicClientId, productionClientId, productionClientSecret }, platformUserId, req) {
  const localId = String(localPublicClientId || '').trim();
  const prodId = String(productionClientId || '').trim();
  const prodSecret = String(productionClientSecret || '').trim();
  const current = await getConfig();
  if (!localId && !prodId && !current?.local_public_client_id && !current?.production_client_id) {
    throw safeProviderError('Add a local Public Client ID or production Client ID first.', 400);
  }
  if (prodId && !prodSecret && (current?.production_client_id !== prodId || !current?.production_client_secret_encrypted)) {
    throw safeProviderError('Production Client Secret is required when adding a production Client ID.', 400);
  }
  const nextLocalId = localId || current?.local_public_client_id || null;
  const nextProdId = prodId || current?.production_client_id || null;
  const nextProdSecret = prodSecret ? encrypt(prodSecret) : current?.production_client_secret_encrypted || null;
  const credentialsChanged = !current || current.local_public_client_id !== nextLocalId || current.production_client_id !== nextProdId || (prodSecret && (!current.production_client_secret_encrypted || decrypt(current.production_client_secret_encrypted) !== prodSecret));
  const redirectUri = getRedirectUri(req);
  await masterDb.query(
    `INSERT INTO platform_zoom_app_config
       (config_key, client_id, client_secret_encrypted, redirect_uri, updated_by, pkce_enabled,
        local_public_client_id, production_client_id, production_client_secret_encrypted)
     VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7, $8)
     ON CONFLICT (config_key) DO UPDATE SET
       client_id = COALESCE(EXCLUDED.local_public_client_id, EXCLUDED.production_client_id),
       client_secret_encrypted = EXCLUDED.production_client_secret_encrypted,
       redirect_uri = EXCLUDED.redirect_uri,
       pkce_enabled = TRUE,
       local_public_client_id = EXCLUDED.local_public_client_id,
       production_client_id = EXCLUDED.production_client_id,
       production_client_secret_encrypted = EXCLUDED.production_client_secret_encrypted,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [CONFIG_KEY, nextLocalId || nextProdId, nextProdSecret, redirectUri, platformUserId, nextLocalId, nextProdId, nextProdSecret]
  );
  const activeMode = getOAuthMode();
  const activeCredentialsChanged = activeMode === 'public_pkce'
    ? current?.local_public_client_id !== nextLocalId
    : current?.production_client_id !== nextProdId || (prodSecret && (!current?.production_client_secret_encrypted || decrypt(current.production_client_secret_encrypted) !== prodSecret));
  if (credentialsChanged && activeCredentialsChanged) await masterDb.query('DELETE FROM platform_zoom_connections WHERE oauth_mode = $1', [activeMode]);
  return getStatus(platformUserId, req);
}

async function startAuthorization(platformUserId) {
  const config = await getConfig();
  const mode = getOAuthMode();
  const credentials = getModeCredentials(config, mode);
  if (!credentials.clientId || (credentials.mode === 'confidential' && !credentials.clientSecretEncrypted)) {
    throw safeProviderError(credentials.mode === 'public_pkce' ? 'Save the local Zoom Public Client ID first.' : 'Save the production Zoom Client ID and Client Secret first.', 400);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const stateHash = crypto.createHash('sha256').update(state).digest('hex');
  await masterDb.query('DELETE FROM platform_zoom_oauth_states WHERE expires_at < NOW()');
  await masterDb.query(
    `INSERT INTO platform_zoom_oauth_states (state_hash, platform_user_id, expires_at, code_verifier_encrypted, oauth_mode)
     VALUES ($1, $2, NOW() + INTERVAL '10 minutes', $3, $4)`, [stateHash, platformUserId, encrypt(verifier), mode]
  );
  const authorizeUrl = new URL('https://zoom.us/oauth/authorize');
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('client_id', credentials.clientId);
  authorizeUrl.searchParams.set('redirect_uri', getRedirectUri());
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('include_granted_scopes', 'true');
  authorizeUrl.searchParams.set('scope', REQUIRED_ZOOM_SCOPES.join(' '));
  if (credentials.mode === 'public_pkce') {
    authorizeUrl.searchParams.set('code_challenge', challenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
  }
  return authorizeUrl.toString();
}

async function startTenantAuthorization(tenantId, userId) {
  const config = await getConfig();
  const mode = getOAuthMode();
  const credentials = getModeCredentials(config, mode);
  if (!credentials.clientId || (credentials.mode === 'confidential' && !credentials.clientSecretEncrypted)) {
    throw safeProviderError('Zoom has not been configured by your workspace administrator yet.', 400);
  }
  const state = `tenant_${crypto.randomBytes(32).toString('hex')}`;
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const stateHash = crypto.createHash('sha256').update(state).digest('hex');
  await masterDb.query('DELETE FROM tenant_zoom_oauth_states WHERE expires_at < NOW()');
  await masterDb.query(
    `INSERT INTO tenant_zoom_oauth_states (state_hash, tenant_id, user_id, oauth_mode, code_verifier_encrypted, expires_at)
     VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '10 minutes')`,
    [stateHash, tenantId, userId, mode, encrypt(verifier)]
  );
  const authorizeUrl = new URL('https://zoom.us/oauth/authorize');
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('client_id', credentials.clientId);
  authorizeUrl.searchParams.set('redirect_uri', getRedirectUri());
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('include_granted_scopes', 'true');
  authorizeUrl.searchParams.set('scope', REQUIRED_ZOOM_SCOPES.join(' '));
  if (credentials.mode === 'public_pkce') {
    authorizeUrl.searchParams.set('code_challenge', challenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
  }
  return authorizeUrl.toString();
}

async function exchangeCode(code, redirectUri, config, verifier, mode) {
  const credentials = getModeCredentials(config, mode);
  if (credentials.mode === 'public_pkce') {
    const response = await fetch(TOKEN_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: credentials.clientId, redirect_uri: redirectUri, code_verifier: verifier }),
    });
    return readResponse(response);
  }
  const clientSecret = decrypt(credentials.clientSecretEncrypted);
  const authorization = Buffer.from(`${credentials.clientId}:${clientSecret}`).toString('base64');
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: `Basic ${authorization}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: credentials.clientId, redirect_uri: redirectUri }),
  });
  return readResponse(response);
}

async function finishAuthorization({ state, code, zoomError }) {
  if (!state) throw safeProviderError('Zoom authorization state is missing or expired.', 400);
  const stateHash = crypto.createHash('sha256').update(state).digest('hex');
  let { rows } = await masterDb.query(
    `DELETE FROM platform_zoom_oauth_states WHERE state_hash = $1 AND expires_at > NOW()
     RETURNING platform_user_id, code_verifier_encrypted, oauth_mode`, [stateHash]
  );
  let tenantState = false;
  if (!rows.length) {
    const tenantResult = await masterDb.query(
      `DELETE FROM tenant_zoom_oauth_states WHERE state_hash = $1 AND expires_at > NOW()
       RETURNING tenant_id, user_id, code_verifier_encrypted, oauth_mode`, [stateHash]
    );
    rows = tenantResult.rows;
    tenantState = rows.length > 0;
  }
  if (!rows.length) throw safeProviderError('Zoom authorization state is invalid or expired. Start Connect again.', 400);
  if (tenantState) {
    const tenantId = rows[0].tenant_id;
    try {
      if (zoomError) return { tenantId, error: 'Zoom authorization was cancelled or denied.' };
      if (!code) throw safeProviderError('Zoom did not return an authorization code.', 400);
      const config = await getConfig();
      if (!config) throw safeProviderError('Zoom app configuration is missing. Ask your workspace administrator to configure it.', 400);
      const mode = rows[0].oauth_mode;
      const token = await exchangeCode(code, getRedirectUri(), config, decrypt(rows[0].code_verifier_encrypted), mode);
      const profileResponse = await fetch(`${API_BASE}/users/me`, { headers: { Authorization: `Bearer ${token.access_token}` } });
      const profile = await readResponse(profileResponse);
      await masterDb.query(
      `INSERT INTO tenant_zoom_connections
         (tenant_id, oauth_mode, zoom_user_id, zoom_email, access_token_encrypted, refresh_token_encrypted, token_expires_at, scopes)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + ($7::text || ' seconds')::interval, $8)
       ON CONFLICT (tenant_id, oauth_mode) DO UPDATE SET zoom_user_id = EXCLUDED.zoom_user_id,
         zoom_email = EXCLUDED.zoom_email, access_token_encrypted = EXCLUDED.access_token_encrypted,
         refresh_token_encrypted = EXCLUDED.refresh_token_encrypted, token_expires_at = EXCLUDED.token_expires_at,
         scopes = EXCLUDED.scopes, connected_at = NOW(), updated_at = NOW()`,
      [tenantId, mode, profile.id || null, profile.email || null, encrypt(token.access_token),
        encrypt(token.refresh_token), Math.max(60, Number(token.expires_in || 3600) - 60), normalizeScopes(token.scope)]
      );
      return { tenantId, connected: true };
    } catch (error) {
      error.tenantIntegration = true;
      error.tenantId = tenantId;
      throw error;
    }
  }
  const platformUserId = rows[0].platform_user_id;
  if (zoomError) return { platformUserId, error: 'Zoom authorization was cancelled or denied.' };
  if (!code) throw safeProviderError('Zoom did not return an authorization code.', 400);

  const config = await getConfig();
  if (!config) throw safeProviderError('Zoom app configuration is missing. Save it and connect again.', 400);
  const redirectUri = getRedirectUri();
  const mode = rows[0].oauth_mode;
  const token = await exchangeCode(code, redirectUri, config, rows[0].code_verifier_encrypted ? decrypt(rows[0].code_verifier_encrypted) : null, mode);
  const profileResponse = await fetch(`${API_BASE}/users/me`, { headers: { Authorization: `Bearer ${token.access_token}` } });
  const profile = await readResponse(profileResponse);
  await masterDb.query(
    `INSERT INTO platform_zoom_connections
       (platform_user_id, zoom_user_id, zoom_email, access_token_encrypted, refresh_token_encrypted, token_expires_at, scopes, oauth_mode)
     VALUES ($1, $2, $3, $4, $5, NOW() + ($6::text || ' seconds')::interval, $7, $8)
     ON CONFLICT (platform_user_id, oauth_mode) DO UPDATE SET
       zoom_user_id = EXCLUDED.zoom_user_id,
       zoom_email = EXCLUDED.zoom_email,
       access_token_encrypted = EXCLUDED.access_token_encrypted,
       refresh_token_encrypted = EXCLUDED.refresh_token_encrypted,
       token_expires_at = EXCLUDED.token_expires_at,
       scopes = EXCLUDED.scopes,
       connected_at = NOW(), updated_at = NOW()`,
    [platformUserId, profile.id || null, profile.email || null, encrypt(token.access_token),
      encrypt(token.refresh_token), Math.max(60, Number(token.expires_in || 3600) - 60), normalizeScopes(token.scope), mode]
  );
  return { platformUserId, connected: true };
}

async function getTenantStatus(tenantId) {
  const mode = getOAuthMode();
  const [config, connection] = await Promise.all([
    getConfig(),
    masterDb.query(`SELECT zoom_email, zoom_user_id, connected_at, scopes FROM tenant_zoom_connections
      WHERE tenant_id = $1 AND oauth_mode = $2`, [tenantId, mode]),
  ]);
  const credentials = getModeCredentials(config, mode);
  return {
    configured: Boolean(credentials.clientId && (mode === 'public_pkce' || credentials.clientSecretEncrypted)),
    oauthMode: mode,
    connected: connection.rowCount > 0,
    zoomEmail: connection.rows[0]?.zoom_email || null,
    zoomUserId: connection.rows[0]?.zoom_user_id || null,
    scopes: connection.rows[0]?.scopes || [],
    connectedAt: connection.rows[0]?.connected_at || null,
  };
}

async function disconnectTenant(tenantId) {
  await masterDb.query('DELETE FROM tenant_zoom_connections WHERE tenant_id = $1 AND oauth_mode = $2', [tenantId, getOAuthMode()]);
}

async function getAccessToken(platformUserId) {
  const mode = getOAuthMode();
  const { rows } = await masterDb.query(
    `SELECT access_token_encrypted, refresh_token_encrypted, token_expires_at
     FROM platform_zoom_connections WHERE platform_user_id = $1 AND oauth_mode = $2`, [platformUserId, mode]
  );
  if (!rows.length) throw safeProviderError('Connect your Zoom account before managing meetings.', 409);
  const connection = rows[0];
  if (new Date(connection.token_expires_at).getTime() > Date.now() + 60_000) return decrypt(connection.access_token_encrypted);

  const config = await getConfig();
  if (!config) throw safeProviderError('Zoom app configuration is missing.', 409);
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const refreshBody = { grant_type: 'refresh_token', refresh_token: decrypt(connection.refresh_token_encrypted) };
  const credentials = getModeCredentials(config, mode);
  if (credentials.mode === 'public_pkce') refreshBody.client_id = credentials.clientId;
  else {
    if (!credentials.clientSecretEncrypted) throw safeProviderError('Production Zoom Client Secret is missing. Save it and reconnect.', 409);
    refreshBody.client_id = credentials.clientId;
    headers.Authorization = `Basic ${Buffer.from(`${credentials.clientId}:${decrypt(credentials.clientSecretEncrypted)}`).toString('base64')}`;
  }
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers,
    body: new URLSearchParams(refreshBody),
  });
  const token = await readResponse(response);
  await masterDb.query(
    `UPDATE platform_zoom_connections SET access_token_encrypted = $2, refresh_token_encrypted = $3,
       token_expires_at = NOW() + ($4::text || ' seconds')::interval, updated_at = NOW()
     WHERE platform_user_id = $1`,
    [platformUserId, encrypt(token.access_token), encrypt(token.refresh_token || decrypt(connection.refresh_token_encrypted)), Math.max(60, Number(token.expires_in || 3600) - 60)]
  );
  return token.access_token;
}

async function getTenantAccessToken(tenantId, forceRefresh = false) {
  const mode = getOAuthMode();
  const { rows } = await masterDb.query(
    `SELECT access_token_encrypted, refresh_token_encrypted, token_expires_at
       FROM tenant_zoom_connections WHERE tenant_id = $1 AND oauth_mode = $2`, [tenantId, mode]
  );
  if (!rows.length) throw safeProviderError('Connect Zoom from Workspace Settings → Integrations first.', 409);
  const connection = rows[0];
  if (!forceRefresh && new Date(connection.token_expires_at).getTime() > Date.now() + 60_000) return decrypt(connection.access_token_encrypted);

  const config = await getConfig();
  if (!config) throw safeProviderError('Zoom app configuration is missing.', 409);
  const credentials = getModeCredentials(config, mode);
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const refreshBody = { grant_type: 'refresh_token', refresh_token: decrypt(connection.refresh_token_encrypted), client_id: credentials.clientId };
  if (mode === 'confidential') {
    if (!credentials.clientSecretEncrypted) throw safeProviderError('Production Zoom Client Secret is missing. Ask your administrator to configure it.', 409);
    headers.Authorization = `Basic ${Buffer.from(`${credentials.clientId}:${decrypt(credentials.clientSecretEncrypted)}`).toString('base64')}`;
  }
  const token = await readResponse(await fetch(TOKEN_URL, { method: 'POST', headers, body: new URLSearchParams(refreshBody) }));
  await masterDb.query(
    `UPDATE tenant_zoom_connections SET access_token_encrypted = $3, refresh_token_encrypted = $4,
       token_expires_at = NOW() + ($5::text || ' seconds')::interval, updated_at = NOW()
     WHERE tenant_id = $1 AND oauth_mode = $2`,
    [tenantId, mode, encrypt(token.access_token), encrypt(token.refresh_token || decrypt(connection.refresh_token_encrypted)), Math.max(60, Number(token.expires_in || 3600) - 60)]
  );
  return token.access_token;
}

async function tenantZoomRequest(tenantId, url, options = {}) {
  let token = await getTenantAccessToken(tenantId);
  let response = await fetch(url, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` } });
  if (response.status === 401) {
    token = await getTenantAccessToken(tenantId, true);
    response = await fetch(url, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` } });
  }
  return readResponse(response);
}

async function listTenantMeetings(tenantId) {
  const data = await tenantZoomRequest(tenantId, `${API_BASE}/users/me/meetings?page_size=100&type=upcoming`);
  return (data.meetings || []).map(({ id, topic, type, start_time, duration, timezone, join_url, status }) => ({ id, topic, type, start_time, duration, timezone, join_url, status }));
}

async function createTenantMeeting(tenantId, input) {
  const topic = String(input.topic || '').trim();
  const startTime = String(input.startTime || '').trim();
  const duration = Number(input.duration);
  const date = new Date(startTime);
  if (!topic || !startTime || !Number.isInteger(duration) || duration < 1 || duration > 1440 || Number.isNaN(date.getTime())) {
    throw safeProviderError('Enter a meeting topic, valid start time, and duration from 1 to 1440 minutes.', 400);
  }
  const meeting = await tenantZoomRequest(tenantId, `${API_BASE}/users/me/meetings`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, type: 2, start_time: date.toISOString(), duration, timezone: input.timezone || 'Asia/Kolkata', agenda: String(input.agenda || '').trim(), settings: { waiting_room: true } }),
  });
  return { id: meeting.id, topic: meeting.topic, type: meeting.type, start_time: meeting.start_time, duration: meeting.duration, timezone: meeting.timezone, join_url: meeting.join_url, status: meeting.status };
}

async function updateTenantMeeting(tenantId, meetingId, input) {
  const topic = String(input.topic || '').trim();
  const startTime = String(input.startTime || '').trim();
  const duration = Number(input.duration);
  const date = new Date(startTime);
  if (!topic || !startTime || !Number.isInteger(duration) || duration < 1 || duration > 1440 || Number.isNaN(date.getTime())) {
    throw safeProviderError('Enter a meeting topic, valid start time, and duration from 1 to 1440 minutes.', 400);
  }
  const meeting = await tenantZoomRequest(tenantId, `${API_BASE}/meetings/${encodeURIComponent(meetingId)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, start_time: date.toISOString(), duration, timezone: input.timezone || 'Asia/Kolkata', agenda: String(input.agenda || '').trim() }),
  });
  return { id: meeting.id || meetingId, topic: meeting.topic || topic, start_time: meeting.start_time || date.toISOString(), duration: meeting.duration || duration, timezone: meeting.timezone || input.timezone || 'Asia/Kolkata', join_url: meeting.join_url || null, status: meeting.status || 'scheduled' };
}

async function listMeetings(platformUserId) {
  const token = await getAccessToken(platformUserId);
  const response = await fetch(`${API_BASE}/users/me/meetings?page_size=100&type=upcoming`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await readResponse(response);
  return (data.meetings || []).map(({ id, topic, type, start_time, duration, timezone, join_url, status }) => ({
    id, topic, type, start_time, duration, timezone, join_url, status,
  }));
}

async function createMeeting(platformUserId, input) {
  const topic = String(input.topic || '').trim();
  const startTime = String(input.startTime || '').trim();
  const duration = Number(input.duration);
  if (!topic || !startTime || !Number.isInteger(duration) || duration < 1 || duration > 1440) {
    throw safeProviderError('Enter a meeting topic, start time, and duration from 1 to 1440 minutes.', 400);
  }
  const date = new Date(startTime);
  if (Number.isNaN(date.getTime())) throw safeProviderError('Enter a valid meeting start time.', 400);
  const token = await getAccessToken(platformUserId);
  const response = await fetch(`${API_BASE}/users/me/meetings`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic,
      type: 2,
      start_time: date.toISOString(),
      duration,
      timezone: input.timezone || 'Asia/Kolkata',
      agenda: String(input.agenda || '').trim(),
      settings: { waiting_room: true },
    }),
  });
  const meeting = await readResponse(response);
  return {
    id: meeting.id,
    topic: meeting.topic,
    type: meeting.type,
    start_time: meeting.start_time,
    duration: meeting.duration,
    timezone: meeting.timezone,
    join_url: meeting.join_url,
    status: meeting.status,
  };
}

async function disconnect(platformUserId) {
  await masterDb.query('DELETE FROM platform_zoom_connections WHERE platform_user_id = $1 AND oauth_mode = $2', [platformUserId, getOAuthMode()]);
}

module.exports = { getStatus, getTenantScopeIssues, saveConfig, startAuthorization, startTenantAuthorization, finishAuthorization, getTenantStatus, disconnectTenant, listMeetings, createMeeting, listTenantMeetings, createTenantMeeting, updateTenantMeeting, disconnect, getRedirectUri, getRegisteredRedirectUri };
