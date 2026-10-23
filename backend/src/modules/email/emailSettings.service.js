/**
 * backend/src/modules/email/emailSettings.service.js
 *
 * Super Admin → System Settings → Email. Saves SMTP, safety and link settings
 * to platform_settings (password AES-256-GCM encrypted), refreshes the cache
 * so changes apply without a restart, and provides test actions + queue stats.
 */

const masterDb = require('../../infrastructure/masterDb');
const ApiError = require('../../common/errors/ApiError');
const { audit } = require('../../common/services/audit.service');
const secretBox = require('../../common/utils/secretBox');
const { buildTransport, verifyTransport } = require('../../infrastructure/mail/mailer');
const { isSenderAccountBlock } = require('./email.worker');
const store = require('./emailSettings.store');
const { escapeHtml } = require('./templates');
const { getMailConfig, deliveryBlockReason, normalizeEncryption, FIELD_MAP } = require('./mail.config');

const TEST_EMAIL_LIMIT = 5;
const TEST_EMAIL_WINDOW_MS = 10 * 60 * 1000;
const testEmailLog = new Map(); // platformUserId -> [timestamps]

const FORM_FIELDS = Object.keys(FIELD_MAP);

function toForm(cfg) {
  return {
    enabled: Boolean(cfg.enabled),
    host: cfg.host || '',
    port: Number(cfg.port) || 465,
    encryption: normalizeEncryption(cfg.encryption),
    username: cfg.user || '',
    from_address: cfg.fromAddress || '',
    from_name: cfg.fromName || '',
    redirect_to: cfg.redirectTo || '',
    platform_app_url: cfg.platformAppUrl || '',
    client_portal_protocol: cfg.clientPortalProtocol || 'https',
    client_portal_port: cfg.clientPortalPort || '',
  };
}

/** Effective config with unsaved form values applied (for test actions). */
function candidateConfig(input = {}) {
  const cfg = { ...getMailConfig() };
  for (const [field, key] of Object.entries(FIELD_MAP)) {
    if (input[field] !== undefined) cfg[key] = input[field];
  }
  if (input.password) cfg.pass = input.password;
  cfg.encryption = normalizeEncryption(cfg.encryption);
  cfg.secure = cfg.encryption === 'ssl';
  cfg.port = Number(cfg.port) || (cfg.secure ? 465 : 587);
  return cfg;
}

function statusOf(cfg) {
  const reason = deliveryBlockReason(cfg);
  if (!reason) return { state: 'SENDING', reason: null };
  if (reason === 'MAIL_DISABLED') return { state: 'DISABLED', reason };
  return { state: 'BLOCKED', reason };
}

async function getEmailSettings() {
  const cfg = getMailConfig();
  const stored = store.getStoredEmailSettings();
  return {
    settings: toForm(cfg),
    password_set: Boolean(cfg.pass),
    password_source: stored.password ? 'portal' : cfg.pass ? 'env' : null,
    password_unreadable: stored.passwordUnreadable,
    encryption_key_configured: secretBox.isConfigured(),
    saved_in_portal: Boolean(stored.updatedAt),
    updated_at: stored.updatedAt,
    environment: cfg.nodeEnv,
    env_tag: cfg.envTag,
    redirect_required: cfg.nodeEnv !== 'production',
    status: statusOf(cfg),
  };
}

async function saveEmailSettings(auth, input) {
  const { password, clear_password: clearPassword, ...values } = input;
  const newPassword = password && password.length ? password : null;

  if (newPassword && !secretBox.isConfigured()) {
    throw ApiError.badRequest(
      'The server has no SETTINGS_ENCRYPTION_KEY, so the SMTP password cannot be stored securely. Add it to the backend environment and restart.',
      'SETTINGS_KEY_MISSING'
    );
  }

  const nodeEnv = getMailConfig().nodeEnv;
  if (values.enabled) {
    if (nodeEnv !== 'production' && !values.redirect_to) {
      throw ApiError.badRequest(
        'Outside production a redirect inbox is required before email can be enabled, so test data never reaches real recipients.',
        'REDIRECT_REQUIRED'
      );
    }
    const stored = store.getStoredEmailSettings();
    const passwordAvailable = clearPassword
      ? Boolean(newPassword || process.env.MAIL_PASSWORD)
      : Boolean(newPassword || stored.password || process.env.MAIL_PASSWORD);
    if (!values.host || !values.username || !values.from_address || !passwordAvailable) {
      throw ApiError.badRequest(
        'SMTP host, username, password and from address are required to enable email.',
        'SMTP_INCOMPLETE'
      );
    }
  }

  const previous = store.getStoredEmailSettings().values || {};
  const changedFields = FORM_FIELDS.filter((f) => JSON.stringify(previous[f]) !== JSON.stringify(values[f]));

  await masterDb.withTransaction(async (client) => {
    await client.query(
      `INSERT INTO platform_settings (setting_key, setting_value, is_encrypted, updated_at)
       VALUES ($1, $2, false, NOW())
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, is_encrypted = false, updated_at = NOW()`,
      [store.SETTINGS_KEY, JSON.stringify(values)]
    );
    if (newPassword) {
      await client.query(
        `INSERT INTO platform_settings (setting_key, setting_value, is_encrypted, updated_at)
         VALUES ($1, $2, true, NOW())
         ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, is_encrypted = true, updated_at = NOW()`,
        [store.PASSWORD_KEY, JSON.stringify({ ciphertext: secretBox.encrypt(newPassword) })]
      );
    } else if (clearPassword) {
      await client.query('DELETE FROM platform_settings WHERE setting_key = $1', [store.PASSWORD_KEY]);
    }
  });

  await store.loadEmailSettings();

  await audit({ auth }, 'EMAIL_SETTINGS_UPDATED', 'SYSTEM_SETTINGS', 'PLATFORM_SETTING', null, {
    setting_key: store.SETTINGS_KEY,
    changed_fields: changedFields,
    password_changed: Boolean(newPassword),
    password_cleared: Boolean(clearPassword && !newPassword),
    enabled: values.enabled,
  });

  return getEmailSettings();
}

function friendlySmtpError(result) {
  if (isSenderAccountBlock(result)) {
    return `Your email provider refused to send from this mailbox (${result.responseCode || 'SMTP'}: "${String(result.message || '').replace(/^Message failed:\s*/i, '').trim()}"). ` +
      'The app settings are fine — enable outbound sending for this mailbox in your provider\'s control panel or contact their support. Ticket emails will keep retrying meanwhile.';
  }
  if (result.code === 'EAUTH' || result.responseCode === 535) return 'Authentication failed: check the SMTP username and password.';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS'].includes(result.code)) {
    return 'Could not reach the SMTP server: check the host, port and encryption.';
  }
  return result.message || 'SMTP error';
}

async function testConnection(input = {}) {
  const cfg = candidateConfig(input.settings || {});
  if (!cfg.host || !cfg.user || !cfg.pass) {
    throw ApiError.badRequest('Enter the SMTP host, username and password first.', 'SMTP_INCOMPLETE');
  }
  const result = await verifyTransport(cfg);
  return result.ok
    ? { ok: true, message: `Connected and authenticated to ${cfg.host}:${cfg.port}.` }
    : { ok: false, code: result.code, message: friendlySmtpError(result), detail: result.message };
}

function checkTestRateLimit(userId) {
  const now = Date.now();
  const recent = (testEmailLog.get(userId) || []).filter((t) => now - t < TEST_EMAIL_WINDOW_MS);
  if (recent.length >= TEST_EMAIL_LIMIT) {
    throw ApiError.badRequest(`Test email limit reached (${TEST_EMAIL_LIMIT} per 10 minutes). Try again later.`, 'TEST_EMAIL_RATE_LIMITED');
  }
  recent.push(now);
  testEmailLog.set(userId, recent);
}

/** Sends one test message directly (explicit admin action; works even while delivery is disabled). */
async function sendTestEmail(auth, { to, settings = {} }) {
  const cfg = candidateConfig(settings);
  if (!cfg.host || !cfg.user || !cfg.pass || !cfg.fromAddress) {
    throw ApiError.badRequest('Enter the SMTP host, username, password and from address first.', 'SMTP_INCOMPLETE');
  }
  checkTestRateLimit(auth.platformUserId || 'unknown');

  const transport = buildTransport(cfg);
  try {
    const info = await transport.sendMail({
      from: { name: cfg.fromName || 'Support', address: cfg.fromAddress },
      to,
      subject: 'One CRM test email',
      text: `This is a test email from One CRM System Settings.\n\nSMTP: ${cfg.host}:${cfg.port} (${cfg.encryption})\nIf you received this, email delivery is configured correctly.`,
      html: `<p>This is a test email from <strong>One CRM System Settings</strong>.</p>
             <p>SMTP: ${escapeHtml(`${cfg.host}:${cfg.port} (${cfg.encryption})`)}</p>
             <p>If you received this, email delivery is configured correctly.</p>`,
      headers: { 'Auto-Submitted': 'auto-generated' },
    });
    await audit({ auth }, 'EMAIL_TEST_SENT', 'SYSTEM_SETTINGS', 'PLATFORM_SETTING', null, { to, host: cfg.host });
    return { ok: true, message: `Test email sent to ${to}.`, message_id: info.messageId };
  } catch (err) {
    const result = { code: err.code, responseCode: err.responseCode, message: err.message };
    return { ok: false, code: err.code || null, message: friendlySmtpError(result), detail: err.message };
  } finally {
    transport.close();
  }
}

async function getEmailStats() {
  const exists = (await masterDb.query("SELECT to_regclass('platform_email_outbox') AS t")).rows[0].t;
  if (!exists) return { available: false };
  const [counts, pending, lastFailure] = await Promise.all([
    masterDb.query(
      `SELECT status, count(*)::int AS count FROM platform_email_outbox
       WHERE created_at > NOW() - interval '24 hours' GROUP BY status`
    ),
    masterDb.query(`SELECT count(*)::int AS count FROM platform_email_outbox WHERE status IN ('PENDING', 'SENDING')`),
    masterDb.query(
      `SELECT updated_at, event_type, to_email, status_reason, last_error FROM platform_email_outbox
       WHERE status = 'FAILED' OR (status = 'PENDING' AND last_error IS NOT NULL)
       ORDER BY updated_at DESC LIMIT 1`
    ),
  ]);
  return {
    available: true,
    last_24h: Object.fromEntries(counts.rows.map((r) => [r.status, r.count])),
    queued: pending.rows[0].count,
    last_problem: lastFailure.rows[0] || null,
  };
}

module.exports = { getEmailSettings, saveEmailSettings, testConnection, sendTestEmail, getEmailStats };
