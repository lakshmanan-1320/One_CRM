/**
 * backend/tests/msg91_endpoints_mock.test.js
 *
 * Mock test suite testing all MSG91 endpoints used in msg91.client.js:
 * 1. sendFlow (Single recipient SMS)
 * 2. sendFlow (Bulk SMS with multiple recipients & personalized variables)
 * 3. getTemplateVersions (Template inspection & version resolution)
 * 4. getAnalytics (Date range SMS analytics & credentials validation)
 * 5. getLogs (Delivery logs & status reporting)
 * 6. Error handling (401 Unauthorized, 418 IP Security, 503 Outage)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const client = require('../src/modules/sms/providers/msg91/msg91.client');
const msg91 = require('../src/modules/sms/providers/msg91/msg91.provider');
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

test('Endpoint 1: sendFlow - Single SMS delivery', async () => {
  mockApiResponse(200, {
    type: 'success',
    message: 'req_single_987654321',
  });

  const response = await client.sendFlow('test-auth-key-123', {
    templateId: 'tpl_welcome_01',
    recipients: [{ mobiles: '919876543210', name: 'John Doe', company: 'Acme Corp' }],
  });

  assert.equal(response.type, 'success');
  assert.equal(response.message, 'req_single_987654321');
  assert.equal(capturedRequests.length, 1);
  assert.match(capturedRequests[0].url, /\/api\/v5\/flow$/);
  assert.equal(capturedRequests[0].method, 'POST');
  assert.equal(capturedRequests[0].headers.authkey, 'test-auth-key-123');
  assert.equal(capturedRequests[0].body.template_id, 'tpl_welcome_01');
  assert.equal(capturedRequests[0].body.recipients.length, 1);
  assert.equal(capturedRequests[0].body.recipients[0].mobiles, '919876543210');
});

test('Endpoint 1 (Bulk): sendFlow - Bulk SMS with 5 recipients & personalized variables', async () => {
  mockApiResponse(200, {
    type: 'success',
    message: 'req_bulk_batch_555',
  });

  const bulkRecipients = [
    { mobiles: '919876543210', name: 'Alice', discount: '10%' },
    { mobiles: '919876543211', name: 'Bob', discount: '15%' },
    { mobiles: '919876543212', name: 'Charlie', discount: '20%' },
    { mobiles: '919876543213', name: 'David', discount: '25%' },
    { mobiles: '919876543214', name: 'Emma', discount: '30%' },
  ];

  const response = await client.sendFlow('test-auth-key-123', {
    templateId: 'tpl_promo_bulk',
    recipients: bulkRecipients,
    shortUrl: true,
  });

  assert.equal(response.type, 'success');
  assert.equal(response.message, 'req_bulk_batch_555');
  assert.equal(capturedRequests[0].body.short_url, '1');
  assert.equal(capturedRequests[0].body.recipients.length, 5);
  assert.equal(capturedRequests[0].body.recipients[2].name, 'Charlie');
  assert.equal(capturedRequests[0].body.recipients[2].discount, '20%');
});

test('Endpoint 2: getTemplateVersions - Fetch template details & variables', async () => {
  mockApiResponse(200, {
    status: 'success',
    data: [
      {
        id: 'ver_1',
        template_name: 'Lead Welcome',
        template: 'Hello ##name##, welcome to ##company##! Call us at ##agent_phone##',
        sender_id: 'MYBRAND',
        DLT_TE_ID: '120115000000123',
        is_active: 1,
      },
    ],
  });

  const response = await client.getTemplateVersions('test-auth-key-123', 'tpl_welcome_01');
  assert.equal(response.status, 'success');
  assert.equal(response.data[0].sender_id, 'MYBRAND');

  // Verify provider parsing
  const parsed = await msg91.getTemplate({ authKey: 'test-auth-key-123' }, 'tpl_welcome_01');
  assert.equal(parsed.name, 'Lead Welcome');
  assert.equal(parsed.senderId, 'MYBRAND');
  assert.equal(parsed.dltTemplateId, '120115000000123');
  assert.deepEqual(parsed.variables, ['name', 'company', 'agent_phone']);
});

test('Endpoint 3: getAnalytics - Retrieve SMS delivery statistics & validate credentials', async () => {
  mockApiResponse(200, {
    status: 'success',
    data: {
      total: 150,
      delivered: 142,
      failed: 5,
      rejected: 3,
    },
  });

  const response = await client.getAnalytics('test-auth-key-123', {
    startDate: '2026-10-01',
    endDate: '2026-10-28',
  });

  assert.equal(response.data.total, 150);
  assert.equal(response.data.delivered, 142);
  assert.match(capturedRequests[0].url, /\/api\/v5\/report\/analytics\/p\/sms\?startDate=2026-10-01&endDate=2026-10-28/);
});

test('Endpoint 4: getLogs - Retrieve message delivery reports & statuses', async () => {
  mockApiResponse(200, {
    status: 'success',
    data: [
      {
        requestId: 'req_001',
        number: '919876543210',
        status: 'Delivered',
        deliveryTime: '2026-10-28 12:30:00',
      },
      {
        requestId: 'req_002',
        number: '919876543211',
        status: 'Failed',
        failureReason: 'Network timeout',
      },
      {
        requestId: 'req_003',
        number: '919876543212',
        status: 'NDNC',
        description: 'DND preference set by recipient',
      },
    ],
  });

  const statuses = await msg91.fetchStatuses({ authKey: 'test-auth-key-123' });
  assert.equal(statuses.length, 3);
  assert.equal(statuses[0].requestId, 'req_001');
  assert.equal(statuses[0].status, 'delivered');
  assert.equal(statuses[1].status, 'failed');
  assert.equal(statuses[2].status, 'rejected');
});

test('Endpoint 5: bodyError handling & HTTP error handling', async () => {
  // Test 401 Unauthorized
  mockApiResponse(401, {
    status: 'fail',
    hasError: true,
    errors: 'Unauthorized',
    code: '401',
    apiError: '418',
  });

  await assert.rejects(
    client.getAnalytics('bad-auth-key', { startDate: '2026-10-28', endDate: '2026-10-28' }),
    (err) => err.code === 'INVALID_CREDENTIALS'
  );

  // Test 503 Provider Unavailable
  mockApiResponse(503, 'Service Temporarily Unavailable');
  await assert.rejects(
    client.sendFlow('key', { templateId: 't', recipients: [{ mobiles: '919876543210' }] }),
    (err) => err.code === 'PROVIDER_UNAVAILABLE' && err.retryable === true
  );
});
