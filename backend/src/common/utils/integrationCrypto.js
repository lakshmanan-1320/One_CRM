/**
 * backend/src/common/utils/integrationCrypto.js
 *
 * AES-256-GCM encryption for integration secrets at rest.
 * Key must be provided via INTEGRATION_ENCRYPTION_KEY (or SETTINGS_ENCRYPTION_KEY).
 * Fails closed at startup if neither key is configured.
 *
 * Provides:
 *   - encryptSecret(plaintext) -> { ciphertext, iv, tag, keyVersion, maskedTail }
 *   - decryptSecret({ ciphertext, iv, tag }) -> plaintext
 *   - verifyHmacSignature(rawBody, signature, secret) -> boolean (constant time)
 *   - generatePublicKey() -> string
 *   - generateSecret() -> string
 *   - maskSecret(secret) -> string
 */

const crypto = require('crypto');

function getKey() {
  const raw = (process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SETTINGS_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  // Accept 32-byte hex (64 chars) or base64 (32 bytes), otherwise stretch with sha256
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
  const b64 = Buffer.from(raw, 'base64');
  if (b64.length === 32 && /^[A-Za-z0-9+/=]+$/.test(raw)) return b64;
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function assertConfigured() {
  const key = getKey();
  if (!key) {
    const err = new Error(
      'INTEGRATION_ENCRYPTION_KEY (or SETTINGS_ENCRYPTION_KEY) is not configured in the environment. Integrations module fails closed.'
    );
    err.code = 'INTEGRATION_ENCRYPTION_KEY_MISSING';
    throw err;
  }
  return key;
}

function maskSecret(secret) {
  if (!secret || typeof secret !== 'string') return '';
  if (secret.length <= 6) return '***';
  return `...${secret.slice(-4)}`;
}

function encryptSecret(plaintext) {
  const key = assertConfigured();
  if (!plaintext || typeof plaintext !== 'string') {
    throw new Error('Plaintext secret must be a non-empty string');
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertextBuffer = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();

  return {
    ciphertext: ciphertextBuffer.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    keyVersion: 'v1',
    maskedTail: maskSecret(plaintext)
  };
}

function decryptSecret(encrypted) {
  const key = assertConfigured();
  if (!encrypted || !encrypted.ciphertext || !encrypted.iv || !encrypted.tag) {
    return null;
  }

  try {
    const iv = Buffer.from(encrypted.iv, 'base64');
    const tag = Buffer.from(encrypted.tag, 'base64');
    const ciphertext = Buffer.from(encrypted.ciphertext, 'base64');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString('utf8');

    return plaintext;
  } catch (err) {
    return null;
  }
}

function verifyHmacSignature(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false;
  try {
    const cleanSig = signature.trim().replace(/^sha256=/, '');
    const expected = crypto
      .createHmac('sha256', secret)
      .update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody)
      .digest('hex');

    const sigBuf = Buffer.from(cleanSig, 'hex');
    const expBuf = Buffer.from(expected, 'hex');
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

function generatePublicKey(prefix = 'pk_live_') {
  return `${prefix}${crypto.randomBytes(16).toString('hex')}`;
}

function generateSecret(prefix = 'whsec_') {
  return `${prefix}${crypto.randomBytes(24).toString('hex')}`;
}

module.exports = {
  assertConfigured,
  maskSecret,
  encryptSecret,
  decryptSecret,
  verifyHmacSignature,
  generatePublicKey,
  generateSecret
};
