/**
 * backend/tests/email-settings.test.js
 *
 * System Settings → Email. Runs inside ONE outer transaction on
 * MASTER_DATABASE_URL that is always ROLLED BACK (no data persists).
 */

require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');

const masterDb = require('../src/infrastructure/masterDb');
const store = require('../src/modules/email/emailSettings.store');
const settingsService = require('../src/modules/email/emailSettings.service');
const platformSettingsService = require('../src/modules/platform/platformSettings.service');
const { getMailConfig, deliveryBlockReason, overrideMailConfig, resetMailConfig } = require('../src/modules/email/mail.config');
const { getTransport, closeTransport } = require('../src/infrastructure/mail/mailer');
const { env } = { env: require('../config/env') };

let client;
const original = { query: masterDb.query, withTransaction: masterDb.withTransaction };
const q = async (sql, params) => (await client.query(sql, params)).rows;
let auth;

const baseInput = (overrides = {}) => ({
  enabled: false,
  host: 'smtp.portal-test.com',
  port: 465,
  encryption: 'ssl',
  username: 'portal-user@portal-test.com',
  from_address: 'noreply@portal-test.com',
  from_name: 'Portal Test',
  redirect_to: 'qa@portal-test.com',
  platform_app_url: 'https://admin.portal-test.com',
  client_portal_protocol: 'https',
  client_portal_port: '',
  ...overrides,
});

test.before(async () => {
  assert.ok(process.env.SETTINGS_ENCRYPTION_KEY, 'SETTINGS_ENCRYPTION_KEY must be set for these tests');
  client = await masterDb.pool.connect();
  await client.query('BEGIN');
  let sp = 0;
  masterDb.query = (text, params) => client.query(text, params);
  masterDb.withTransaction = async (cb) => {
    const name = `s_${++sp}`;
    await client.query(`SAVEPOINT ${name}`);
    try { const r = await cb(client); await client.query(`RELEASE SAVEPOINT ${name}`); return r; }
    catch (e) { await client.query(`ROLLBACK TO SAVEPOINT ${name}`); throw e; }
  };
  // Start from a clean slate inside the transaction.
  await client.query('DELETE FROM platform_settings WHERE setting_key = ANY($1::varchar[])', [store.RESERVED_SETTING_KEYS]);
  await store.loadEmailSettings();
  overrideMailConfig({ nodeEnv: 'development' });
  const [sa] = await q("SELECT * FROM platform_users WHERE role='super_admin' AND platform_user_status='active' LIMIT 1");
  auth = { type: 'platform', panel: 'super_admin', platformUserId: sa.platform_user_id, user: sa };
});

test.after(async () => {
  await client.query('ROLLBACK');
  Object.assign(masterDb, original);
  resetMailConfig();
  store.resetEmailSettingsCache();
  closeTransport();
  client.release();
  await masterDb.pool.end();
});

test('.env values apply until settings are saved in the portal', async () => {
  const cfg = getMailConfig();
  assert.equal(cfg.host, env.mail.host);
  assert.equal(cfg.user, env.mail.user);
  const view = await settingsService.getEmailSettings();
  assert.equal(view.saved_in_portal, false);
  assert.equal(view.password_source, env.mail.pass ? 'env' : null);
});

test('saved settings apply immediately without a restart (config + SMTP transport)', async () => {
  const before = getTransport();
  await settingsService.saveEmailSettings(auth, baseInput({ password: 'Portal-Secret-123' }));
  const cfg = getMailConfig();
  assert.equal(cfg.host, 'smtp.portal-test.com');
  assert.equal(cfg.user, 'portal-user@portal-test.com');
  assert.equal(cfg.pass, 'Portal-Secret-123');
  assert.equal(cfg.redirectTo, 'qa@portal-test.com');
  assert.equal(cfg.platformAppUrl, 'https://admin.portal-test.com');
  assert.notEqual(getTransport(), before, 'transport rebuilt for the new SMTP settings');
  const audit = await q("SELECT new_data FROM platform_audit_logs WHERE action='EMAIL_SETTINGS_UPDATED' ORDER BY created_at DESC LIMIT 1");
  assert.equal(audit[0].new_data.password_changed, true);
  assert.ok(!JSON.stringify(audit[0].new_data).includes('Portal-Secret-123'), 'audit log never contains the password');
});

test('password is write-only and encrypted at rest', async () => {
  const view = await settingsService.getEmailSettings();
  assert.ok(!JSON.stringify(view).includes('Portal-Secret-123'), 'API never returns the password');
  assert.equal(view.password_set, true);
  assert.equal(view.password_source, 'portal');

  const [row] = await q('SELECT setting_value, is_encrypted FROM platform_settings WHERE setting_key=$1', [store.PASSWORD_KEY]);
  assert.equal(row.is_encrypted, true);
  assert.match(row.setting_value.ciphertext, /^v1:/);
  assert.ok(!JSON.stringify(row).includes('Portal-Secret-123'));

  // Blank password on a later save keeps the stored one.
  await settingsService.saveEmailSettings(auth, baseInput({ from_name: 'Renamed', password: '' }));
  assert.equal(getMailConfig().pass, 'Portal-Secret-123');
  assert.equal(getMailConfig().fromName, 'Renamed');
});

test('enabling outside production requires a redirect inbox and complete SMTP', async () => {
  await assert.rejects(
    settingsService.saveEmailSettings(auth, baseInput({ enabled: true, redirect_to: '' })),
    (err) => err.code === 'REDIRECT_REQUIRED'
  );
  await assert.rejects(
    settingsService.saveEmailSettings(auth, baseInput({ enabled: true, host: '' })),
    (err) => err.code === 'SMTP_INCOMPLETE'
  );
  const view = await settingsService.saveEmailSettings(auth, baseInput({ enabled: true }));
  assert.equal(view.status.state, 'SENDING');
  assert.equal(deliveryBlockReason(getMailConfig()), null);
});

test('generic settings endpoints cannot read or write the email keys', async () => {
  const all = await platformSettingsService.getAllSettings();
  assert.ok(!all.some((r) => store.RESERVED_SETTING_KEYS.includes(r.setting_key)));
  await assert.rejects(platformSettingsService.getSettingByKey(store.PASSWORD_KEY), (err) => err.code === 'RESERVED_SETTING');
  await assert.rejects(
    platformSettingsService.updateSetting(auth, store.PASSWORD_KEY, { ciphertext: 'attacker' }, true),
    (err) => err.code === 'RESERVED_SETTING'
  );
});

test('a changed encryption key is detected, never silently used', async () => {
  const realKey = process.env.SETTINGS_ENCRYPTION_KEY;
  process.env.SETTINGS_ENCRYPTION_KEY = 'a-different-key';
  try {
    await store.loadEmailSettings();
    const view = await settingsService.getEmailSettings();
    assert.equal(view.password_unreadable, true);
    assert.notEqual(getMailConfig().pass, 'Portal-Secret-123');
  } finally {
    process.env.SETTINGS_ENCRYPTION_KEY = realKey;
    await store.loadEmailSettings();
  }
  assert.equal(getMailConfig().pass, 'Portal-Secret-123');
});

test('removing the saved password falls back to the .env password', async () => {
  await settingsService.saveEmailSettings(auth, baseInput({ clear_password: true }));
  assert.equal((await q('SELECT count(*)::int n FROM platform_settings WHERE setting_key=$1', [store.PASSWORD_KEY]))[0].n, 0);
  assert.equal(getMailConfig().pass, env.mail.pass);
});

test('unsaved portal fields fall back to .env individually', async () => {
  await client.query(
    `UPDATE platform_settings SET setting_value = $2 WHERE setting_key = $1`,
    [store.SETTINGS_KEY, JSON.stringify({ host: 'only-host.portal-test.com' })]
  );
  await store.loadEmailSettings();
  const cfg = getMailConfig();
  assert.equal(cfg.host, 'only-host.portal-test.com');
  assert.equal(cfg.user, env.mail.user);
  assert.equal(cfg.fromAddress, env.mail.fromAddress);
});

test('test connection reports bad credentials clearly (live)', { skip: process.env.MAIL_LIVE_TEST !== '1' }, async () => {
  const result = await settingsService.testConnection({
    settings: { host: env.mail.host, port: 465, encryption: 'ssl', username: env.mail.user, password: 'definitely-wrong' },
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /Authentication failed/);
});
