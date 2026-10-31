/**
 * backend/tests/bulksms.test.js
 *
 * BulkSMS provider unit tests.
 * Covers: Basic Auth generation, Profile validation, Send message (single/batch),
 * Delivery status mapping, and Error handling (401, 403, 500).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const client = require('../src/modules/sms/providers/bulksms/bulksms.client');
const bulksms = require('../src/modules/sms/providers/bulksms/bulksms.provider');
const SmsProviderError = require('../src/modules/sms/providers/smsProviderError');

const realFetch = global.fetch;
let capturedRequests = [];

function mockApiResponse(statusCode, responseBody) {
  capturedRequests = [];
  global.fetch = async (url, options) => {
    capturedRequests.push({
      url: String(url),
      method: options.method,
      headers: options.headers,
      body: options.body ? JSON.parse(options.body) : null,
    });
    return {
      ok: statusCode >= 200 && statusCode < 300,
      status: statusCode,
      text: async () => (typeof responseBody === 'string' ? responseBody : JSON.stringify(responseBody)),
    };
  };
}

test.afterEach(() => {
  global.fetch = realFetch;
});

// ── Authentication & Phone formatting ────────────────────────────────────────

test('basicAuthHeader creates correct Base64 Basic Auth token', () => {
  const { basicAuthHeader } = client._internals;
  assert.equal(
    basicAuthHeader('user123', 'secret456'),
    'Basic ' + Buffer.from('user123:secret456').toString('base64')
  );
});

test('formatE164 normalizes phone numbers with leading plus', () => {
  const { formatE164 } = bulksms._internals;
  assert.equal(formatE164('919876543210'), '+919876543210');
  assert.equal(formatE164('+447700900000'), '+447700900000');
  assert.equal(formatE164('1 (415) 555-2671'), '+14155552671');
  assert.equal(formatE164(''), null);
});

// ── Profile / Credentials Validation ─────────────────────────────────────────

test('validateCredentials calls GET /profile and returns username and balance', async () => {
  mockApiResponse(200, {
    id: 'user_001',
    username: 'acme_corp',
    credits: { balance: 450.75 },
    quota: { remaining: 5000 },
  });

  const result = await bulksms.validateCredentials({
    tokenId: 'tok_abc',
    tokenSecret: 'sec_xyz',
  });

  assert.equal(result.ok, true);
  assert.equal(result.details.username, 'acme_corp');
  assert.equal(result.details.credits, 450.75);
  assert.equal(capturedRequests.length, 1);
  assert.match(capturedRequests[0].url, /\/v1\/profile$/);
  assert.equal(capturedRequests[0].method, 'GET');
  assert.equal(
    capturedRequests[0].headers.authorization,
    'Basic ' + Buffer.from('tok_abc:sec_xyz').toString('base64')
  );
});

test('validateCredentials rejects invalid token with non-retryable error', async () => {
  mockApiResponse(401, {
    type: 'https://developer.bulksms.com/json/v1/errors/#unauthorized',
    title: 'Unauthorized',
    status: 401,
    detail: 'Invalid credentials provided.',
  });

  await assert.rejects(
    bulksms.validateCredentials({ tokenId: 'bad_token', tokenSecret: 'bad_secret' }),
    (err) => err instanceof SmsProviderError && err.code === 'INVALID_CREDENTIALS' && err.retryable === false
  );
});

// ── Send Message ─────────────────────────────────────────────────────────────

test('send calls POST /messages with E.164 recipient, body, and sender ID', async () => {
  mockApiResponse(201, [
    {
      id: 'msg_987654321',
      type: 'SENT',
      from: 'BRIGHT',
      to: '+919876543210',
      body: 'Hello John, welcome to BrightPath!',
      status: { id: 'ACCEPTED.null', type: 'ACCEPTED' },
    },
  ]);

  const result = await bulksms.send(
    { tokenId: 'tok_abc', tokenSecret: 'sec_xyz' },
    {
      mobile: '919876543210',
      body: 'Hello John, welcome to BrightPath!',
      sender: 'BRIGHT',
    }
  );

  assert.equal(result.requestId, 'msg_987654321');
  assert.equal(capturedRequests.length, 1);
  assert.match(capturedRequests[0].url, /\/v1\/messages\?auto-unicode=true$/);
  assert.equal(capturedRequests[0].method, 'POST');
  assert.deepEqual(capturedRequests[0].body, {
    to: '+919876543210',
    body: 'Hello John, welcome to BrightPath!',
    from: 'BRIGHT',
  });
});

test('sendBatch dispatches multiple messages in a single request', async () => {
  mockApiResponse(201, [
    { id: 'msg_1', to: '+919876543210', status: { type: 'ACCEPTED' } },
    { id: 'msg_2', to: '+919876543211', status: { type: 'ACCEPTED' } },
  ]);

  const batch = [
    { to: '+919876543210', body: 'Msg 1', from: 'ACME' },
    { to: '+919876543211', body: 'Msg 2', from: 'ACME' },
  ];

  const response = await client.sendBatch('tok_abc', 'sec_xyz', batch);
  assert.equal(response.length, 2);
  assert.equal(capturedRequests[0].body.length, 2);
});

// ── Status Sync / Delivery Logs ──────────────────────────────────────────────

test('fetchStatuses maps DELIVERED to delivered and FAILED to failed', async () => {
  mockApiResponse(200, [
    {
      id: 'msg_101',
      to: '+919876543210',
      submission: { date: '2026-10-28T12:00:00Z' },
      status: { type: 'DELIVERED' },
    },
    {
      id: 'msg_102',
      to: '+919876543211',
      submission: { date: '2026-10-28T12:05:00Z' },
      status: { type: 'FAILED', subtype: 'BLOCKED' },
    },
    {
      id: 'msg_103',
      to: '+919876543212',
      status: { type: 'SENT' }, // In flight: should be skipped
    },
  ]);

  const statuses = await bulksms.fetchStatuses({ tokenId: 'tok_abc', tokenSecret: 'sec_xyz' });
  assert.equal(statuses.length, 2);
  assert.equal(statuses[0].requestId, 'msg_101');
  assert.equal(statuses[0].status, 'delivered');
  assert.equal(statuses[1].requestId, 'msg_102');
  assert.equal(statuses[1].status, 'failed');
  assert.equal(statuses[1].detail, 'Failed: BLOCKED');
});

// ── Error Handling ───────────────────────────────────────────────────────────

test('error handling properly classifies 403 Insufficient Credits', async () => {
  mockApiResponse(403, {
    type: 'https://developer.bulksms.com/json/v1/errors#insufficient-credits',
    title: 'Insufficient Credits',
    status: 403,
    detail: 'Account credits exhausted.',
  });

  await assert.rejects(
    bulksms.send(
      { tokenId: 'tok', tokenSecret: 'sec' },
      { mobile: '919876543210', body: 'Test' }
    ),
    (err) => err.code === 'INSUFFICIENT_CREDITS' && err.retryable === false
  );
});

test('error handling treats 500 outages as retryable', async () => {
  mockApiResponse(503, 'Service Temporarily Unavailable');

  await assert.rejects(
    bulksms.send(
      { tokenId: 'tok', tokenSecret: 'sec' },
      { mobile: '919876543210', body: 'Test' }
    ),
    (err) => err.code === 'PROVIDER_UNAVAILABLE' && err.retryable === true
  );
});
