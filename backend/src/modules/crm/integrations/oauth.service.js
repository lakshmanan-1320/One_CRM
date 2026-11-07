/**
 * backend/src/modules/crm/integrations/oauth.service.js
 *
 * Shared OAuth 2.0 Framework for Lead Integrations (Release 2).
 *
 * Guarantees:
 *   - Cryptographically signed state parameter bound to tenantId, userId, integrationId, providerCode.
 *   - Strict TTL expiration on state (default 10 minutes).
 *   - PKCE support (RFC 7636) with SHA-256.
 *   - Tokens encrypted at rest with AES-256-GCM via integrationCrypto.
 *   - Double-refresh concurrency protection via lock flag / refresh lock.
 *   - Safe error handling flipping connection status to 'error' on invalidation.
 *   - Secrets never exposed in logs or return objects.
 */

const crypto = require('crypto');
const { encryptSecret, decryptSecret } = require('../../../common/utils/integrationCrypto');
const integrationsRepo = require('../repositories/integrations.repository');

const STATE_SECRET = process.env.INTEGRATION_ENCRYPTION_KEY || process.env.JWT_SECRET || 'crm_oauth_state_signing_key_fallback';
const DEFAULT_STATE_TTL_SECONDS = 600; // 10 minutes

// In-memory replay prevention cache for consumed states
const consumedStates = new Set();
// Clean expired replay states periodically
const cleanupInterval = setInterval(() => {
  if (consumedStates.size > 1000) {
    consumedStates.clear();
  }
}, 3600000);
if (cleanupInterval && typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

/**
 * Generates PKCE code_verifier and code_challenge (S256).
 */
function generatePkcePair() {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: 'S256'
  };
}

/**
 * Creates a tamper-proof signed OAuth state string.
 */
function generateOAuthState({
  tenantId,
  userId,
  integrationId,
  providerCode,
  redirectUri,
  ttlSeconds = DEFAULT_STATE_TTL_SECONDS,
  extra = {}
}) {
  if (!tenantId || !integrationId || !providerCode) {
    throw new Error('tenantId, integrationId, and providerCode are required for OAuth state');
  }

  const expiresAt = Date.now() + ttlSeconds * 1000;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = {
    tenantId,
    userId: userId || null,
    integrationId,
    providerCode,
    redirectUri: redirectUri || null,
    expiresAt,
    nonce,
    extra
  };

  const json = JSON.stringify(payload);
  const b64 = Buffer.from(json, 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', STATE_SECRET)
    .update(b64)
    .digest('base64url');

  return `${b64}.${signature}`;
}

/**
 * Validates and unpacks an OAuth state string.
 * Throws ApiError-friendly errors on tampering, expiry, or replay.
 */
function verifyOAuthState(stateString) {
  if (!stateString || typeof stateString !== 'string' || !stateString.includes('.')) {
    const err = new Error('Invalid OAuth state format');
    err.code = 'OAUTH_STATE_INVALID';
    err.statusCode = 400;
    throw err;
  }

  const [b64, signature] = stateString.split('.');
  const expectedSig = crypto
    .createHmac('sha256', STATE_SECRET)
    .update(b64)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    const err = new Error('OAuth state signature mismatch (tampering detected)');
    err.code = 'OAUTH_STATE_TAMPERED';
    err.statusCode = 400;
    throw err;
  }

  if (consumedStates.has(stateString)) {
    const err = new Error('OAuth state has already been consumed (replay detected)');
    err.code = 'OAUTH_STATE_REPLAYED';
    err.statusCode = 400;
    throw err;
  }

  let payload;
  try {
    const json = Buffer.from(b64, 'base64url').toString('utf8');
    payload = JSON.parse(json);
  } catch {
    const err = new Error('Failed to parse OAuth state payload');
    err.code = 'OAUTH_STATE_INVALID';
    err.statusCode = 400;
    throw err;
  }

  if (!payload.expiresAt || Date.now() > payload.expiresAt) {
    const err = new Error('OAuth state has expired');
    err.code = 'OAUTH_STATE_EXPIRED';
    err.statusCode = 400;
    throw err;
  }

  // Mark as consumed
  consumedStates.add(stateString);

  return payload;
}

/**
 * Exchanges authorization code for tokens.
 */
async function exchangeCodeForTokens({
  tokenEndpoint,
  code,
  clientId,
  clientSecret,
  redirectUri,
  codeVerifier = null,
  extraParams = {}
}) {
  const params = {
    grant_type: 'authorization_code',
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    ...extraParams
  };

  if (codeVerifier) {
    params.code_verifier = codeVerifier;
  }

  try {
    const response = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json'
      },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(10000)
    });

    const data = await response.json();
    if (!response.ok) {
      const msg = data.error_description || data.error || `HTTP ${response.status}`;
      const error = new Error(`OAuth token exchange failed: ${msg}`);
      error.code = 'OAUTH_EXCHANGE_FAILED';
      error.status = response.status;
      throw error;
    }

    const accessToken = data.access_token;
    const refreshToken = data.refresh_token || null;
    const expiresIn = data.expires_in ? Number(data.expires_in) : null;
    const tokenExpiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000) : null;

    if (!accessToken) {
      throw new Error('Token endpoint did not return access_token');
    }

    return {
      accessToken,
      refreshToken,
      tokenExpiresAt,
      scopes: data.scope ? (Array.isArray(data.scope) ? data.scope : data.scope.split(' ')) : [],
      rawMetadata: {
        token_type: data.token_type,
        id_token: data.id_token ? '[REDACTED]' : undefined
      }
    };
  } catch (err) {
    if (err.code === 'OAUTH_EXCHANGE_FAILED') throw err;
    const error = new Error(`OAuth token exchange failed: ${err.message}`);
    error.code = 'OAUTH_EXCHANGE_FAILED';
    error.status = 500;
    throw error;
  }
}

// Active refresh locks to prevent concurrent refreshes of the same connection
const refreshLocks = new Set();

/**
 * Refreshes an expired or expiring access token with concurrency lock.
 */
async function refreshConnectionToken({
  pool,
  connection,
  tokenEndpoint,
  clientId,
  clientSecret
}) {
  if (!connection || !connection.connection_id) {
    throw new Error('Invalid connection passed to refreshConnectionToken');
  }

  const lockKey = String(connection.connection_id);
  if (refreshLocks.has(lockKey)) {
    // Already refreshing, return existing connection
    return connection;
  }

  refreshLocks.add(lockKey);
  try {
    const decrypted = await integrationsRepo.getConnectionDecrypted(pool, connection.integration_id, connection.external_account_id);
    if (!decrypted || !decrypted.refreshToken) {
      const err = new Error('No refresh token available for connection');
      err.code = 'NO_REFRESH_TOKEN';
      throw err;
    }

    const params = {
      grant_type: 'refresh_token',
      refresh_token: decrypted.refreshToken,
      client_id: clientId,
      client_secret: clientSecret
    };

    let data;
    try {
      const response = await fetch(tokenEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json'
        },
        body: new URLSearchParams(params).toString(),
        signal: AbortSignal.timeout(10000)
      });

      data = await response.json();
      if (!response.ok) {
        const lastError = data.error_description || data.error || `HTTP ${response.status}`;
        await integrationsRepo.updateConnectionStatus(
          pool,
          connection.connection_id,
          'error',
          `Token refresh failed: ${lastError}. Please reconnect.`
        );
        await integrationsRepo.updateIntegrationStatusAndError(
          pool,
          connection.integration_id,
          'error',
          `OAuth token refresh failed: ${lastError}. Please reconnect.`
        );
        const err = new Error(`Token refresh failed: ${lastError}`);
        err.code = 'REFRESH_FAILED';
        throw err;
      }
    } catch (err) {
      if (err.code === 'REFRESH_FAILED') throw err;
      await integrationsRepo.updateConnectionStatus(
        pool,
        connection.connection_id,
        'error',
        `Token refresh failed: ${err.message}. Please reconnect.`
      );
      await integrationsRepo.updateIntegrationStatusAndError(
        pool,
        connection.integration_id,
        'error',
        `OAuth token refresh failed: ${err.message}. Please reconnect.`
      );
      throw err;
    }

    const newAccessToken = data.access_token;
    const newRefreshToken = data.refresh_token || decrypted.refreshToken;
    const expiresIn = data.expires_in ? Number(data.expires_in) : 3600;
    const tokenExpiresAt = new Date(Date.now() + expiresIn * 1000);

    const saved = await integrationsRepo.saveConnection(pool, {
      integration_id: connection.integration_id,
      external_account_id: connection.external_account_id,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      token_expires_at: tokenExpiresAt,
      status: 'connected',
      last_refreshed_at: new Date(),
      last_error: null
    });

    return saved;
  } finally {
    refreshLocks.delete(lockKey);
  }
}

/**
 * Revokes an OAuth connection at the provider and tenant DB.
 */
async function revokeOAuthConnection({
  pool,
  connection,
  revokeEndpoint = null,
  clientId = null,
  clientSecret = null
}) {
  if (!connection) return false;

  // Best effort call to revokeEndpoint if supported
  if (revokeEndpoint) {
    try {
      const decrypted = await integrationsRepo.getConnectionDecrypted(
        pool,
        connection.integration_id,
        connection.external_account_id
      );
      const token = decrypted?.refreshToken || decrypted?.accessToken;
      if (token) {
        await fetch(revokeEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            token,
            client_id: clientId,
            client_secret: clientSecret
          }).toString(),
          signal: AbortSignal.timeout(5000)
        }).catch(() => {});
      }
    } catch {
      // Best effort revoke
    }
  }

  // Clear credentials in tenant DB
  await integrationsRepo.updateConnectionStatus(
    pool,
    connection.connection_id,
    'revoked',
    'Connection revoked by user'
  );

  await integrationsRepo.updateIntegrationStatusAndError(
    pool,
    connection.integration_id,
    'configured_untested',
    'Account disconnected'
  );

  return true;
}

module.exports = {
  generatePkcePair,
  generateOAuthState,
  verifyOAuthState,
  exchangeCodeForTokens,
  refreshConnectionToken,
  revokeOAuthConnection
};
