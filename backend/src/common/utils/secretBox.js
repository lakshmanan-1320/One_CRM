/**
 * backend/src/common/utils/secretBox.js
 *
 * AES-256-GCM encryption for secrets stored in the database (e.g. the SMTP
 * password in platform_settings). The key lives only in the server
 * environment (SETTINGS_ENCRYPTION_KEY), never next to the data it protects.
 *
 * Format: v1:<iv b64>:<auth tag b64>:<ciphertext b64>
 */

const crypto = require('crypto');

function getKey() {
  const raw = (process.env.SETTINGS_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  // Accept 32-byte hex/base64 keys; any other string is stretched with SHA-256.
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
  const b64 = Buffer.from(raw, 'base64');
  if (b64.length === 32 && /^[A-Za-z0-9+/=]+$/.test(raw)) return b64;
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function isConfigured() {
  return Boolean(getKey());
}

function encrypt(plaintext) {
  const key = getKey();
  if (!key) {
    const err = new Error('SETTINGS_ENCRYPTION_KEY is not configured on the server.');
    err.code = 'SETTINGS_KEY_MISSING';
    throw err;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ciphertext.toString('base64')].join(':');
}

/** Returns the plaintext, or null when the key is missing/wrong or data is tampered. */
function decrypt(payload) {
  const key = getKey();
  if (!key || typeof payload !== 'string') return null;
  const [version, iv, tag, data] = payload.split(':');
  if (version !== 'v1' || !iv || !tag || !data) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch (_) {
    return null;
  }
}

module.exports = { encrypt, decrypt, isConfigured };
