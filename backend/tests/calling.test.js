/**
 * backend/tests/calling.test.js
 *
 * Calling (TCN) unit tests. Run: npm run test:calling
 *
 * No database and no real TCN calls: `fetch` is replaced per test, so these
 * check the exact request shapes TCN expects and how failures are reported.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const tcn = require('../src/modules/calling/tcn.client');
const callingService = require('../src/modules/calling/calling.service');

const { toLocalNumber, toApiError } = callingService._internals;

const config = {
  auth_url: 'https://auth.tcn.com/auth',
  token_url: 'https://auth.tcn.com/token',
  api_base_url: 'https://api.bom.tcn.com',
  audience: null,
};

const realFetch = global.fetch;
let calls = [];
function mockFetch(status, body) {
  calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return { status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  };
}
test.afterEach(() => { global.fetch = realFetch; });

// ── Numbers ──────────────────────────────────────────────────────────────────
test('numbers are sent to TCN as 10 local digits', () => {
  assert.equal(toLocalNumber('+91 98765 43210'), '9876543210');
  assert.equal(toLocalNumber('919876543210'), '9876543210');
  assert.equal(toLocalNumber('09876543210'), '9876543210');
  assert.equal(toLocalNumber('98765-43210'), '9876543210');
  assert.equal(toLocalNumber('12345'), null);
  assert.equal(toLocalNumber(''), null);
});

// ── OAuth ────────────────────────────────────────────────────────────────────
test('sign-in URL carries client, callback, offline access and state', () => {
  const url = new URL(tcn.buildAuthorizeUrl(config, { clientId: 'cid', redirectUri: 'https://app/cb', state: 'abc|xyz' }));
  assert.equal(url.origin + url.pathname, 'https://auth.tcn.com/auth');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), 'cid');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app/cb');
  assert.match(url.searchParams.get('scope'), /offline_access/);
  assert.equal(url.searchParams.get('state'), 'abc|xyz');
  assert.equal(url.searchParams.get('audience'), null);

  const withAudience = new URL(tcn.buildAuthorizeUrl({ ...config, audience: 'https://api.bom.tcn.com/' }, { clientId: 'c', redirectUri: 'r', state: 's' }));
  assert.equal(withAudience.searchParams.get('audience'), 'https://api.bom.tcn.com/');
});

test('code exchange is form-encoded and returns both tokens', async () => {
  mockFetch(200, { access_token: 'AT', refresh_token: 'RT', expires_in: 3600 });
  const tokens = await tcn.exchangeCode(config, { clientId: 'cid', clientSecret: 'sec', code: 'C0DE', redirectUri: 'https://app/cb' });
  assert.deepEqual(tokens, { accessToken: 'AT', refreshToken: 'RT', expiresIn: 3600 });
  assert.equal(calls[0].url, 'https://auth.tcn.com/token');
  assert.equal(calls[0].options.headers['Content-Type'], 'application/x-www-form-urlencoded');
  const form = new URLSearchParams(calls[0].options.body);
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('code'), 'C0DE');
  assert.equal(form.get('client_secret'), 'sec');
});

test('a rejected refresh token asks the caller to reconnect', async () => {
  mockFetch(403, { error: 'invalid_grant' });
  await assert.rejects(tcn.refreshAccessToken(config, { clientId: 'c', clientSecret: 's', refreshToken: 'old' }), (err) => {
    assert.equal(err.code, 'TCN_AUTH_REJECTED');
    assert.equal(toApiError(err).code, 'CALLING_RECONNECT_REQUIRED');
    return true;
  });
});

// ── Operator API ─────────────────────────────────────────────────────────────
test('keep-alive sends a real boolean and the session as text', async () => {
  mockFetch(200, { statusDesc: 'READY', currentSessionId: '7524846' });
  await tcn.getAgentStatus(config, 'AT', { sessionSid: 7524846, keepAlive: true });
  assert.equal(calls[0].url, 'https://api.bom.tcn.com/api/v0alpha/acd/agentgetstatus');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer AT');
  assert.deepEqual(JSON.parse(calls[0].options.body), { sessionSid: '7524846', performKeepAlive: true });
});

test('process manual dial uses 10 digits plus a separate country code', async () => {
  mockFetch(200, { scrubbedCall: { callSid: '46688891', taskGroupSid: '153358', isDialValidationOk: true } });
  await tcn.processManualDial(config, 'AT', {
    agentSid: '2023041', callerId: '8037738156', clientSid: '478', phoneNumber: '9912095770', countryCode: '91', countrySid: '10',
  });
  const { call } = JSON.parse(calls[0].options.body);
  assert.equal(call.agentSid, 2023041);
  assert.equal(call.phoneNumber, '9912095770');
  assert.equal(call.countryCode, '91');
  assert.equal(call.countrySid, '10');
  assert.equal(call.doRecord, 'true');
  assert.equal(call.callDataType, 'manual');
});

test('manual dial start sends integers and real booleans', async () => {
  mockFetch(200, {});
  await tcn.manualDialStart(config, 'AT', {
    sessionSid: '15386287', huntGroupSid: '3191', callSid: '46688891', agentSid: '2023041', taskGroupSid: '153357',
    callerId: '8037738156', clientSid: '478', phoneNumber: '9912095770', countryCode: '91', countrySid: '10',
  });
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.agentSessionSid, 15386287);
  assert.equal(body.huntGroupSid, 3191);
  assert.equal(body.simpleCallData.callSid, 46688891);
  assert.equal(body.simpleCallData.clientSid, 478);
  assert.equal(body.simpleCallData.doRecord, true);
  assert.equal(body.simpleCallData.countrySid, 10);
});

test('keypad sends the session in the query string and * as 10', async () => {
  mockFetch(200, {});
  await tcn.playDtmf(config, 'AT', { sessionSid: '9082211', digit: 10 });
  assert.equal(calls[0].url, 'https://api.bom.tcn.com/api/v0alpha/acd/playdtmf?sessionSid=9082211');
  assert.deepEqual(JSON.parse(calls[0].options.body), { dtmfDigits: [10] });
});

test('hang-up sends both documented shapes', async () => {
  mockFetch(200, {});
  await tcn.disconnectCall(config, 'AT', { sessionSid: '15393554', callSid: '46688891' });
  assert.deepEqual(JSON.parse(calls[0].options.body), { sessionSid: '15393554', callSid: '46688891', reason: 'endcall' });
});

test('an expired token and TCN errors are reported clearly', async () => {
  mockFetch(401, { message: 'unauthorized' });
  await assert.rejects(tcn.setReady(config, 'AT', { sessionSid: '1' }), (err) => err.code === 'TCN_TOKEN_EXPIRED');

  mockFetch(400, { message: 'Client does not own call' });
  await assert.rejects(tcn.dialManualPrepare(config, 'AT', { sessionSid: '1' }), (err) => {
    assert.equal(err.code, 'TCN_REJECTED');
    assert.match(toApiError(err).message, /Client does not own call/);
    return true;
  });

  global.fetch = async () => { throw new Error('ECONNRESET'); };
  await assert.rejects(tcn.holdCall(config, 'AT', { sessionSid: '1' }), (err) =>
    err.code === 'TCN_UNREACHABLE' && toApiError(err).status === 503);
});

// ── Incoming, webhooks, recordings, transfer, auto dialer ────────────────────
const { mapResult, customerFromRows, toE164, audioExtension, isPublicUrl } = callingService._internals;

test('TCN call results map to statuses (number codes included)', () => {
  const inbound = { inbound: true };
  assert.equal(mapResult('2100', 42), 'completed');
  assert.equal(mapResult('Answered Linkcall', 0), 'answered');
  assert.equal(mapResult('No Answer', 0, inbound), 'missed');
  assert.equal(mapResult('No Answer', 0), 'no_answer');
  assert.equal(mapResult('Busy', 0), 'busy');
  assert.equal(mapResult('Rejected', 0, inbound), 'rejected');
  assert.equal(mapResult('Rejected', 0), 'no_answer');
  assert.equal(mapResult('Invalid Number', 0), 'failed');
  assert.equal(mapResult('DNC Scrubbed', 0), 'blocked');
  assert.equal(mapResult('9999', 0, inbound), 'missed');
  assert.equal(mapResult('9999', 0), 'no_answer');
});

test('call outcomes: SIP codes, reasons and who ended the call', () => {
  const outcome = require('../src/modules/calling/callOutcome');
  assert.deepEqual(outcome.fromSipCode(486), { status: 'busy', reason: 'busy' });
  assert.deepEqual(outcome.fromSipCode('404'), { status: 'failed', reason: 'invalid_number' });
  assert.deepEqual(outcome.fromSipCode(480), { status: 'no_answer', reason: 'unreachable' });
  assert.deepEqual(outcome.fromSipCode(603), { status: 'no_answer', reason: 'declined_by_customer' });
  assert.deepEqual(outcome.fromSipCode(503), { status: 'failed', reason: 'network_error' });
  assert.equal(outcome.fromSipCode(0), null);
  assert.equal(outcome.fromSipCode(200), null);
  assert.equal(outcome.fromProviderResult('Invalid', 0).reason, 'invalid_number');

  assert.equal(outcome.defaultReason('completed', 'agent'), 'agent_hangup');
  assert.equal(outcome.defaultReason('completed', 'customer'), 'customer_hangup');
  assert.equal(outcome.defaultReason('canceled'), 'agent_canceled');
  assert.equal(outcome.defaultEndedBy('canceled'), 'agent');
  assert.equal(outcome.defaultEndedBy('dropped'), 'system');
  assert.equal(outcome.reasonText('agent_busy'), 'You were on another call');
  assert.equal(outcome.reasonText('nope'), null);
  for (const status of ['busy', 'blocked', 'dropped', 'unknown']) assert.ok(outcome.TERMINAL_STATUSES.has(status));
});

test('softphone call results accept reason, who ended it and the SIP code', () => {
  const { callResultSchema, incomingSchema, holdSchema } = require('../src/modules/calling/calling.validation');
  const ok = callResultSchema.safeParse({ status: 'busy', reason: 'busy', endedBy: 'system', sipCode: '486' });
  assert.equal(ok.success, true);
  assert.equal(ok.data.sipCode, 486);
  assert.equal(callResultSchema.safeParse({ status: 'completed', reason: 'made_up' }).success, false);
  assert.equal(callResultSchema.safeParse({ status: 'completed', endedBy: 'boss' }).success, false);
  assert.equal(incomingSchema.safeParse({ source: 'sip', busy: true }).success, true);
  assert.equal(holdSchema.safeParse({ sessionSid: '123', callLogId: 'not-a-uuid' }).success, false);
});

test('caller lookup prefers the dialled phone row over callerId/phoneNumber', () => {
  const body = { callerId: '4446000000', rows: [
    { isPhone: true, dialedNumber: false, fieldValue: '4446000000' },
    { isPhone: true, dialedNumber: true, fieldValue: '9876543210' },
  ] };
  assert.equal(customerFromRows(body), '9876543210');
  assert.equal(customerFromRows({}), null);
});

test('outside transfer numbers are sent as E.164', () => {
  assert.equal(toE164('9876543210'), '+919876543210');
  assert.equal(toE164('09876543210'), '+919876543210');
  assert.equal(toE164('+1 415 555 2671'), '+14155552671');
  assert.equal(toE164('919876543210'), '+919876543210');
  assert.equal(toE164(''), null);
});

test('recordings must really be WAV or MP3', () => {
  assert.equal(audioExtension(Buffer.from('RIFF....WAVEfmt '), 'audio/wav'), 'wav');
  assert.equal(audioExtension(Buffer.from([0x49, 0x44, 0x33, 0x04]), 'audio/mpeg'), 'mp3');
  assert.equal(audioExtension(Buffer.from([0xff, 0xfb, 0x90, 0x00]), ''), 'mp3');
  assert.equal(audioExtension(Buffer.from('<html>error</html>'), 'text/html'), null);
});

test('recording downloads refuse private addresses', async () => {
  assert.equal(await isPublicUrl('http://127.0.0.1/rec'), false);
  assert.equal(await isPublicUrl('http://192.168.1.5/rec'), false);
  assert.equal(await isPublicUrl('ftp://example.com/rec'), false);
});

test('auto dialer file has key=value lines, the marker, then CSV', () => {
  const text = tcn.leadDripFile('TOKEN', { description: 'Oct push', task_sid: '55' },
    ['Phone Number', 'Customer Name', 'Lead Code'], [['9876543210', 'Shah, Meera', 'abc']]);
  assert.equal(text, [
    'login.accessToken=TOKEN',
    'file.1.description=Oct push',
    'file.1.task_sid=55',
    '____DATA-START____',
    'Phone Number,Customer Name,Lead Code',
    '9876543210,"Shah, Meera",abc',
  ].join('\n') + '\n');
});

test('transfer start holds the caller and uses the right endpoint', async () => {
  mockFetch(200, {});
  await tcn.startTransfer(config, 'AT', 'number', { sessionSid: '77', callerId: '+918037738156', destination: '+919876543210' });
  assert.match(calls[0].url, /\/acd\/transferwarmtooutboundstart$/);
  assert.deepEqual(JSON.parse(calls[0].options.body), { sessionSid: '77', callerId: '+918037738156', destination: '+919876543210', callerHold: true });
  mockFetch(200, {});
  await tcn.setTransferMemberMuted(config, 'AT', { sessionSid: '77', memberIdentifier: 'm1', mute: false });
  assert.match(calls[0].url, /\/acd\/unmutetransfermember$/);
});

test('incoming caller lookup sends integer ids and the call type', async () => {
  mockFetch(200, { rows: [] });
  await tcn.getClientInfoData(config, 'AT', { callSid: '46688891', callType: 'OUTBOUND', taskSid: '12' });
  assert.deepEqual(JSON.parse(calls[0].options.body), { call_sid: 46688891, call_type: 'OUTBOUND', task_sid: 12 });
});

// ── Auto dialer ──────────────────────────────────────────────────────────────
const dialer = require('../src/modules/calling/dialer.service')._internals;

test('auto dialer reads CSV with quotes, commas and a BOM', () => {
  const rows = dialer.parseCsv('\uFEFFPhone,Name,Note\r\n9876543210,"Rao, K","said ""call later"""\n9123456780,Asha,\n');
  assert.deepEqual(rows, [
    ['Phone', 'Name', 'Note'],
    ['9876543210', 'Rao, K', 'said "call later"'],
    ['9123456780', 'Asha', ''],
  ]);
});

test('auto dialer suggests which file column fills each phone service column', () => {
  const map = dialer.suggestColumnMap(
    ['Phone Number', 'Customer Name', 'Emi', 'Due Date'],
    ['Name', 'Mobile', 'EMI Amount', 'due_date', 'City'],
  );
  assert.deepEqual(map, { 'Phone Number': 1, 'Customer Name': 0, Emi: 2, 'Due Date': 3 });
});

test('auto dialer turns call results into number results', () => {
  assert.equal(dialer.contactStatusFor('completed'), 'connected');
  assert.equal(dialer.contactStatusFor('answered'), 'connected');
  assert.equal(dialer.contactStatusFor('busy'), 'busy');
  assert.equal(dialer.contactStatusFor('no_answer'), 'no_answer');
  assert.equal(dialer.contactStatusFor('failed', 'Invalid number'), 'invalid');
  assert.equal(dialer.contactStatusFor('failed', 'Network error'), 'failed');
  assert.equal(dialer.contactStatusFor('blocked'), 'blocked');
  assert.equal(dialer.contactStatusFor('unknown'), null);
});

test('auto dialer reads Excel cells as plain text', () => {
  assert.equal(dialer.cellText(9876543210), '9876543210');
  assert.equal(dialer.cellText({ richText: [{ text: 'Ra' }, { text: 'vi' }] }), 'Ravi');
  assert.equal(dialer.cellText({ formula: 'A1', result: 42 }), '42');
  assert.equal(dialer.cellText(new Date(Date.UTC(2026, 5, 25))), '25-06-2026');
  assert.equal(dialer.cellText(null), '');
  assert.deepEqual(dialer.templateColumns({ lead_drip_columns: 'Phone Number, Customer Name ,' }), ['Phone Number', 'Customer Name']);
});

test('auto dialer upload confirmation needs a column map', () => {
  const { dialerConfirmSchema, dialerCampaignSchema } = require('../src/modules/calling/calling.validation');
  assert.equal(dialerConfirmSchema.safeParse({ columnMap: { 'Phone Number': 1, Emi: null } }).success, true);
  assert.equal(dialerConfirmSchema.safeParse({ columnMap: { 'Phone Number': -1 } }).success, false);
  assert.equal(dialerCampaignSchema.safeParse({ name: ' ' }).success, false);
});
