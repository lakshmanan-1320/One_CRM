/**
 * backend/tests/sms.test.js
 *
 * SMS module unit tests. Run: npm run test:sms
 *
 * No database and no real MSG91 calls: `fetch` is replaced per test, so these
 * cover request shapes, MSG91's "error inside HTTP 200" responses, phone
 * formatting and template variables.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const client = require('../src/modules/sms/providers/msg91/msg91.client');
const msg91 = require('../src/modules/sms/providers/msg91/msg91.provider');
const SmsProviderError = require('../src/modules/sms/providers/smsProviderError');
const {
  normalizeMobile,
  defaultVariables,
  resolveVariables,
  renderTemplate,
} = require('../src/modules/sms/sms.utils');

const realFetch = global.fetch;
let calls = [];

function mockFetch(status, body) {
  calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return { ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  };
}

test.afterEach(() => { global.fetch = realFetch; });

// ── Phone numbers ────────────────────────────────────────────────────────────
test('normalizeMobile adds the default country code to local numbers', () => {
  assert.equal(normalizeMobile('98765 43210', '91'), '919876543210');
  assert.equal(normalizeMobile('098765-43210', '91'), '919876543210');
  assert.equal(normalizeMobile('+91 98765 43210', '91'), '919876543210');
  assert.equal(normalizeMobile('0044 7911 123456', '91'), '447911123456');
  assert.equal(normalizeMobile('+1 (415) 555-2671', '91'), '14155552671');
});

test('normalizeMobile rejects values that cannot be a mobile number', () => {
  assert.equal(normalizeMobile('', '91'), null);
  assert.equal(normalizeMobile('12345', '91'), null);
  assert.equal(normalizeMobile('abc', '91'), null);
});

// ── Template variables ───────────────────────────────────────────────────────
test('template variables are detected, pre-filled and rendered', () => {
  const keys = msg91._internals.extractVariables('Hi ##name##, from ##company##. Ref ##VAR1## ##name##');
  assert.deepEqual(keys, ['name', 'company', 'VAR1']);

  const variables = defaultVariables(keys);
  assert.deepEqual(variables.map((v) => v.mapTo), ['lead.name', 'company.name', '']);
  assert.equal(variables[2].label, 'Value 1');

  const values = resolveVariables(variables, { lead: { name: 'Asha' }, companyName: 'BrightPath' });
  assert.deepEqual(values, { name: 'Asha', company: 'BrightPath', VAR1: '' });
  assert.equal(renderTemplate('Hi ##name##, from ##company##.', values), 'Hi Asha, from BrightPath.');
});

// ── MSG91 client ─────────────────────────────────────────────────────────────
test('send posts a flow request with the authkey header and returns the request id', async () => {
  mockFetch(200, { type: 'success', message: '5e1e93cad6fc054d8e759a5b' });
  const result = await msg91.send({ authKey: 'key-123' }, { templateId: 'tpl-1', mobile: '919876543210', variables: { name: 'Asha' } });

  assert.deepEqual(result, { requestId: '5e1e93cad6fc054d8e759a5b' });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v5\/flow$/);
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.authkey, 'key-123');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    template_id: 'tpl-1',
    short_url: '0',
    realTimeResponse: '1',
    recipients: [{ mobiles: '919876543210', name: 'Asha' }],
  });
});

test('an error reported inside an HTTP 200 response is treated as a failure', async () => {
  mockFetch(200, { error: "Date must be provided in 'yyyy-MM-dd' format." });
  await assert.rejects(client.getLogs('k', { startDate: 'x', endDate: 'y' }), (err) =>
    err instanceof SmsProviderError && err.code === 'PROVIDER_REJECTED' && !err.retryable);

  mockFetch(200, { data: [], status: 'error', hasError: true, errors: 'Template content type could not be fetched.' });
  await assert.rejects(client.getTemplateVersions('k', 't'), /could not be fetched/);
});

test('a rejected auth key is not retried', async () => {
  mockFetch(401, { status: 'fail', hasError: true, errors: 'Unauthorized', code: '401' });
  await assert.rejects(msg91.validateCredentials({ authKey: 'bad' }), (err) =>
    err.code === 'INVALID_CREDENTIALS' && err.retryable === false);
});

test('provider outages are retryable', async () => {
  mockFetch(503, 'Service Unavailable');
  await assert.rejects(msg91.send({ authKey: 'k' }, { templateId: 't', mobile: '919876543210' }), (err) =>
    err.code === 'PROVIDER_UNAVAILABLE' && err.retryable === true);

  global.fetch = async () => { throw new Error('ECONNRESET'); };
  await assert.rejects(msg91.send({ authKey: 'k' }, { templateId: 't', mobile: '919876543210' }), (err) =>
    err.code === 'PROVIDER_UNREACHABLE' && err.retryable === true);
});

test('validateCredentials calls analytics for today only', async () => {
  mockFetch(200, { data: {} });
  await msg91.validateCredentials({ authKey: 'k' });
  const url = new URL(calls[0].url);
  const today = new Date().toISOString().slice(0, 10);
  assert.equal(url.pathname, '/api/v5/report/analytics/p/sms');
  assert.equal(url.searchParams.get('startDate'), today);
  assert.equal(url.searchParams.get('endDate'), today);
});

// ── Template details and delivery logs parsing ───────────────────────────────
test('getTemplate picks the active version and reads its variables', async () => {
  mockFetch(200, {
    status: 'success',
    data: [
      { id: 'v1', template: 'Old ##name##', is_active: 0 },
      { id: 'v2', template: 'Hello ##name##, call ##agent##', is_active: 1, sender_id: 'BRIGHT', DLT_TE_ID: '1107000000' },
    ],
  });
  const template = await msg91.getTemplate({ authKey: 'k' }, 'tpl');
  assert.equal(template.body, 'Hello ##name##, call ##agent##');
  assert.deepEqual(template.variables, ['name', 'agent']);
  assert.equal(template.dltTemplateId, '1107000000');
});

test('getTemplate reports a missing template clearly', async () => {
  mockFetch(200, { status: 'success', data: [] });
  await assert.rejects(msg91.getTemplate({ authKey: 'k' }, 'nope'), (err) => err.code === 'TEMPLATE_NOT_FOUND');
});

test('delivery logs are mapped to delivered / failed / rejected and pending rows skipped', async () => {
  mockFetch(200, {
    data: [
      { requestId: 'r1', number: '919876543210', status: 'Delivered' },
      { requestId: 'r2', number: '919876543211', status: 'Failed' },
      { requestId: 'r3', number: '919876543212', status: 'NDNC' },
      { requestId: 'r4', number: '919876543213', status: 'Sent' },
    ],
  });
  const results = await msg91.fetchStatuses({ authKey: 'k' });
  assert.deepEqual(results.map((r) => [r.requestId, r.status]), [['r1', 'delivered'], ['r2', 'failed'], ['r3', 'rejected']]);
  assert.match(calls[0].url, /\/api\/v5\/report\/logs\/p\/sms\?startDate=\d{4}-\d{2}-\d{2}&endDate=\d{4}-\d{2}-\d{2}$/);
});

test('status words are normalized safely', () => {
  const { normalizeStatus } = msg91._internals;
  assert.equal(normalizeStatus('DELIVERED'), 'delivered');
  assert.equal(normalizeStatus('Undelivered'), 'failed');
  assert.equal(normalizeStatus('Rejected'), 'rejected');
  assert.equal(normalizeStatus(1), 'delivered');
  assert.equal(normalizeStatus('Submitted'), null);
  assert.equal(normalizeStatus(undefined), null);
});
