/**
 * backend/src/modules/email/emailSettings.store.js
 *
 * In-memory cache of the email settings saved from Super Admin → System
 * Settings (platform_settings). mail.config.js reads this cache synchronously,
 * so ticket transactions never wait on a settings query.
 *
 * Refreshed at startup, after every save, and periodically (for other backend
 * instances). Fields not saved in the portal fall back to .env values.
 */

const masterDb = require('../../infrastructure/masterDb');
const secretBox = require('../../common/utils/secretBox');

const SETTINGS_KEY = 'email_settings';
const PASSWORD_KEY = 'email_smtp_password';
// Only the dedicated email endpoints may read or write these keys.
const RESERVED_SETTING_KEYS = Object.freeze([SETTINGS_KEY, PASSWORD_KEY]);

const EMPTY = Object.freeze({
  values: {},
  password: null,
  passwordStored: false,
  passwordUnreadable: false,
  updatedAt: null,
  loadedAt: null,
});

let cache = EMPTY;
let refreshTimer = null;

async function loadEmailSettings(db = masterDb) {
  try {
    const res = await db.query(
      `SELECT setting_key, setting_value, updated_at FROM platform_settings WHERE setting_key = ANY($1::varchar[])`,
      [RESERVED_SETTING_KEYS]
    );
    const byKey = Object.fromEntries(res.rows.map((r) => [r.setting_key, r]));
    const stored = byKey[PASSWORD_KEY]?.setting_value?.ciphertext || null;
    const password = stored ? secretBox.decrypt(stored) : null;
    if (stored && password === null) {
      console.error('[EmailSettings] Saved SMTP password cannot be decrypted (SETTINGS_ENCRYPTION_KEY missing or changed).');
    }
    cache = {
      values: byKey[SETTINGS_KEY]?.setting_value || {},
      password,
      passwordStored: Boolean(stored),
      passwordUnreadable: Boolean(stored) && password === null,
      updatedAt: byKey[SETTINGS_KEY]?.updated_at || null,
      loadedAt: new Date(),
    };
  } catch (err) {
    // Keep the previous cache (or .env defaults) if the DB is briefly unavailable.
    console.error('[EmailSettings] Failed to load settings:', err.message);
  }
  return cache;
}

function getStoredEmailSettings() {
  return cache;
}

function startEmailSettingsRefresh(intervalMs = 30000) {
  if (refreshTimer) return;
  refreshTimer = setInterval(() => loadEmailSettings().catch(() => {}), intervalMs);
  refreshTimer.unref?.();
}

function stopEmailSettingsRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
}

/** Tests: drop the cache so only .env/overrides apply. */
function resetEmailSettingsCache() {
  cache = EMPTY;
}

module.exports = {
  SETTINGS_KEY,
  PASSWORD_KEY,
  RESERVED_SETTING_KEYS,
  loadEmailSettings,
  getStoredEmailSettings,
  startEmailSettingsRefresh,
  stopEmailSettingsRefresh,
  resetEmailSettingsCache,
};
