/**
 * backend/src/modules/crm/integrations/utils/metaWebhookHelper.js
 *
 * Inbound webhook verification helper for Meta-family and Hub-signature protocols
 * (Meta Lead Ads, WhatsApp Cloud API, Instagram).
 *
 * Guarantees:
 *   - Raw-body HMAC-SHA256 verification against X-Hub-Signature-256 header using timingSafeEqual.
 *   - Handles GET subscription challenge verification (hub.mode === 'subscribe', hub.verify_token, hub.challenge).
 *   - Constant-time verification prevents timing attacks.
 */

const crypto = require('crypto');

/**
 * Validates Meta subscription challenge on GET requests.
 * Returns challenge string on success, throws on mismatch.
 */
function handleSubscriptionChallenge(query, expectedVerifyToken) {
  const mode = query['hub.mode'];
  const token = query['hub.verify_token'];
  const challenge = query['hub.challenge'];

  if (mode !== 'subscribe') {
    const err = new Error('Invalid hub.mode for subscription');
    err.code = 'INVALID_HUB_MODE';
    err.statusCode = 400;
    throw err;
  }

  if (!expectedVerifyToken) {
    const err = new Error('Platform verify token is not configured');
    err.code = 'VERIFY_TOKEN_NOT_CONFIGURED';
    err.statusCode = 500;
    throw err;
  }

  const tokenBuf = Buffer.from(String(token || ''), 'utf8');
  const expBuf = Buffer.from(String(expectedVerifyToken), 'utf8');

  if (tokenBuf.length !== expBuf.length || !crypto.timingSafeEqual(tokenBuf, expBuf)) {
    const err = new Error('Verify token mismatch');
    err.code = 'VERIFY_TOKEN_MISMATCH';
    err.statusCode = 403;
    throw err;
  }

  return challenge;
}

/**
 * Verifies X-Hub-Signature-256 raw-body HMAC signature using constant-time comparison.
 */
function verifyHubSignature(rawBody, headerSignature, appSecret) {
  if (!rawBody || !headerSignature || !appSecret) {
    return false;
  }

  try {
    const cleanSig = headerSignature.trim().replace(/^sha256=/, '');
    const expected = crypto
      .createHmac('sha256', appSecret)
      .update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody)
      .digest('hex');

    const sigBuf = Buffer.from(cleanSig, 'hex');
    const expBuf = Buffer.from(expected, 'hex');

    if (sigBuf.length !== expBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

module.exports = {
  handleSubscriptionChallenge,
  verifyHubSignature
};
