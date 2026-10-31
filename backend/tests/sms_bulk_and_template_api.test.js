/**
 * backend/tests/sms_bulk_and_template_api.test.js
 *
 * Tests for MSG91 & BulkSMS:
 * 1. Automatic template creation via API (POST /api/v5/sms/addTemplate).
 * 2. Bulk SMS dispatch with multi-lead variable resolution.
 */

const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const msg91Client = require('../src/modules/sms/providers/msg91/msg91.client');
const msg91Provider = require('../src/modules/sms/providers/msg91/msg91.provider');
const bulksmsProvider = require('../src/modules/sms/providers/bulksms/bulksms.provider');
const smsService = require('../src/modules/sms/sms.service');

test('msg91Client.addTemplate posts to /api/v5/sms/addTemplate and returns generated template_id', async () => {
  const originalFetch = global.fetch;
  global.fetch = mock.fn(async (url, init) => {
    assert.match(url.toString(), /\/api\/v5\/sms\/addTemplate/);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.authkey, 'test-auth-key');
    const parsedBody = JSON.parse(init.body);
    assert.equal(parsedBody.template_name, 'holiday_promo');
    assert.equal(parsedBody.sender_id, 'ASH');
    return new Response(JSON.stringify({
      status: 'success',
      data: {
        template_id: '6ae2dba5774ad84a8808cc62',
        msg: 'Template created successfully',
      },
      hasError: false,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  });

  try {
    const res = await msg91Client.addTemplate('test-auth-key', {
      template: 'Hello ##name##, special holiday discount for ##company##!',
      templateName: 'holiday_promo',
      senderId: 'ASH',
    });
    assert.equal(res?.data?.template_id, '6ae2dba5774ad84a8808cc62');
  } finally {
    global.fetch = originalFetch;
  }
});

test('msg91Provider.createTemplate calls client and formats template response', async () => {
  const originalFetch = global.fetch;
  global.fetch = mock.fn(async () => {
    return new Response(JSON.stringify({
      status: 'success',
      data: {
        template_id: '6ae2dba5774ad84a8808cc62',
        msg: 'Template created successfully',
      },
      hasError: false,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  });

  try {
    const res = await msg91Provider.createTemplate(
      { authKey: 'test-auth-key' },
      {
        name: 'holiday_promo',
        body: 'Hello ##name##, special holiday discount for ##company##!',
        senderId: 'ASH',
      }
    );
    assert.equal(res.providerTemplateId, '6ae2dba5774ad84a8808cc62');
    assert.deepEqual(res.variables, ['name', 'company']);
    assert.equal(res.senderId, 'ASH');
  } finally {
    global.fetch = originalFetch;
  }
});

test('msg91Provider.sendBulk formats recipients array and returns requestId', async () => {
  const originalFetch = global.fetch;
  global.fetch = mock.fn(async (url, init) => {
    assert.match(url.toString(), /\/api\/v5\/flow/);
    const parsed = JSON.parse(init.body);
    assert.equal(parsed.template_id, '6ae2dba5774ad84a8808cc62');
    assert.equal(parsed.recipients.length, 3);
    assert.equal(parsed.recipients[0].mobiles, '971501111111');
    assert.equal(parsed.recipients[0].name, 'Sarah');
    return new Response(JSON.stringify({
      type: 'success',
      message: 'req-bulk-flow-778899',
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  });

  try {
    const res = await msg91Provider.sendBulk(
      { authKey: 'test-auth-key' },
      {
        templateId: '6ae2dba5774ad84a8808cc62',
        recipients: [
          { mobile: '971501111111', variables: { name: 'Sarah', company: 'Acme' } },
          { mobile: '971502222222', variables: { name: 'Ali', company: 'Star' } },
          { mobile: '971503333333', variables: { name: 'John', company: 'Nexus' } },
        ],
      }
    );
    assert.equal(res.requestId, 'req-bulk-flow-778899');
  } finally {
    global.fetch = originalFetch;
  }
});

test('bulksmsProvider.createTemplate generates slug and extracts variables', async () => {
  const res = await bulksmsProvider.createTemplate(
    {},
    {
      name: 'Welcome Lead Email & SMS',
      body: 'Hello ##name##, welcome to ##company##! We are here to help.',
      senderId: 'CRM',
    }
  );
  assert.match(res.providerTemplateId, /^welcome_lead_email_sms_/);
  assert.deepEqual(res.variables, ['name', 'company']);
  assert.equal(res.senderId, 'CRM');
});

test('bulksmsProvider.createTemplate extracts BulkSMS {F0} and {fn} placeholders', async () => {
  const res = await bulksmsProvider.createTemplate(
    {},
    {
      name: 'Positional BulkSMS Template',
      body: 'Welcome {fn######}, your balance at {F1######} is ready.',
      senderId: 'VeryLongSenderIdentifier',
    }
  );
  assert.deepEqual(res.variables, ['fn', 'F1']);
  assert.equal(res.senderId, 'VeryLongSen'); // Truncated to 11 chars for BulkSMS compliance
});

test('bulksmsProvider.sendBulk calls sendBatch with pre-rendered bodies and E.164 recipients', async () => {
  const originalFetch = global.fetch;
  global.fetch = mock.fn(async (url, init) => {
    assert.match(url.toString(), /\/v1\/messages\?auto-unicode=true/);
    assert.equal(init.method, 'POST');
    const parsed = JSON.parse(init.body);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].to, '+971508642825');
    assert.equal(parsed[0].body, 'Hello Prince, welcome to BrightPath Learning');
    assert.equal(parsed[1].to, '+918825909442');
    assert.equal(parsed[1].body, 'Hello Ashmitha, welcome to BrightPath Learning');
    return new Response(JSON.stringify([
      { id: 'bulk-msg-001', to: '+971508642825', status: { type: 'ACCEPTED' } },
      { id: 'bulk-msg-002', to: '+918825909442', status: { type: 'ACCEPTED' } },
    ]), { status: 201, headers: { 'content-type': 'application/json' } });
  });

  try {
    const res = await bulksmsProvider.sendBulk(
      { tokenId: 'tok_123', tokenSecret: 'sec_456' },
      {
        templateId: 'tpl_welcome',
        sender: 'BrightPath Learning Pvt Ltd',
        recipients: [
          {
            mobile: '971508642825',
            body: 'Hello ##name##, welcome to ##company##',
            variables: { name: 'Prince', company: 'BrightPath Learning' },
          },
          {
            mobile: '918825909442',
            body: 'Hello ##name##, welcome to ##company##',
            variables: { name: 'Ashmitha', company: 'BrightPath Learning' },
          },
        ],
      }
    );
    assert.equal(res.requestId, 'bulk-msg-001');
    assert.equal(res.count, 2);
    assert.equal(res.messages.length, 2);
    assert.equal(res.messages[1].id, 'bulk-msg-002');
  } finally {
    global.fetch = originalFetch;
  }
});

