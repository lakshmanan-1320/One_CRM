/**
 * backend/src/modules/email/mail.config.js
 *
 * Single access point for effective mail settings:
 *   .env defaults (config/env.js)  <  Super Admin portal settings  <  test overrides
 * A portal field that was never saved (undefined/null) falls back to .env.
 */

const { mail, nodeEnv } = require('../../../config/env');
const { getStoredEmailSettings } = require('./emailSettings.store');

let overrides = {};

const ENCRYPTIONS = ['ssl', 'starttls', 'none'];

function normalizeEncryption(value) {
  const v = String(value || '').toLowerCase();
  if (v === 'tls') return 'starttls';
  return ENCRYPTIONS.includes(v) ? v : 'ssl';
}

// Portal field -> effective config key
const FIELD_MAP = {
  enabled: 'enabled',
  host: 'host',
  port: 'port',
  encryption: 'encryption',
  username: 'user',
  from_address: 'fromAddress',
  from_name: 'fromName',
  redirect_to: 'redirectTo',
  platform_app_url: 'platformAppUrl',
  client_portal_protocol: 'clientPortalProtocol',
  client_portal_port: 'clientPortalPort',
};

function portalOverrides() {
  const stored = getStoredEmailSettings();
  const out = {};
  for (const [field, key] of Object.entries(FIELD_MAP)) {
    const value = stored.values?.[field];
    if (value !== undefined && value !== null) out[key] = value;
  }
  if (stored.password) out.pass = stored.password;
  return out;
}

function getMailConfig() {
  const cfg = {
    ...mail,
    encryption: normalizeEncryption(process.env.MAIL_ENCRYPTION || (mail.secure ? 'ssl' : 'starttls')),
    nodeEnv,
    ...portalOverrides(),
    ...overrides,
  };
  cfg.encryption = normalizeEncryption(cfg.encryption);
  cfg.secure = cfg.encryption === 'ssl';
  cfg.port = Number(cfg.port) || (cfg.secure ? 465 : 587);
  cfg.platformAppUrl = String(cfg.platformAppUrl || '').replace(/\/+$/, '');
  cfg.clientPortalPort = cfg.clientPortalPort ? String(cfg.clientPortalPort) : '';
  return cfg;
}

function overrideMailConfig(partial) {
  overrides = { ...overrides, ...partial };
}

function resetMailConfig() {
  overrides = {};
}

/**
 * Whether a newly enqueued row may ever be delivered, and why not.
 * Non-production environments must redirect every email to a redirect inbox
 * so development and test data never reaches real recipients.
 */
function deliveryBlockReason(cfg = getMailConfig()) {
  if (!cfg.enabled) return 'MAIL_DISABLED';
  if (cfg.nodeEnv !== 'production' && !cfg.redirectTo) return 'NO_DEV_REDIRECT';
  if (!cfg.host || !cfg.user || !cfg.pass || !cfg.fromAddress) return 'SMTP_NOT_CONFIGURED';
  return null;
}

module.exports = { getMailConfig, overrideMailConfig, resetMailConfig, deliveryBlockReason, normalizeEncryption, FIELD_MAP };
