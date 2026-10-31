/**
 * src/modules/sms/providers/mock/mock.provider.js
 *
 * Test-mode provider for development and QA. Sends nothing: it returns fake
 * references and reports them delivered after a short delay. Numbers ending in
 * 0000 are reported as failed so both outcomes can be tried.
 * Never available when NODE_ENV=production (see providers/index.js).
 */

const crypto = require('crypto');
const SmsProviderError = require('../smsProviderError');

const DELIVERY_DELAY_MS = 20 * 1000;
const sent = new Map(); // requestId -> { mobile, at }

module.exports = {
  key: 'mock',
  name: 'Test mode (no real SMS)',
  featureCode: null,
  fields: [
    { name: 'authKey', label: 'Test key', type: 'secret', required: true,
      help: 'Any value works. Use "invalid" to see a failed check.' },
  ],

  async validateCredentials({ authKey }) {
    if (authKey === 'invalid') {
      throw new SmsProviderError('The test key was rejected.', { code: 'INVALID_CREDENTIALS' });
    }
    return { ok: true };
  },

  async getTemplate(_credentials, templateId) {
    const body = 'Hello ##name##, thank you for your interest in ##company##.';
    return { body, variables: ['name', 'company'], name: `Test template ${templateId}`, senderId: null, dltTemplateId: null };
  },

  async createTemplate(_credentials, { name, body, senderId, dltTemplateId }) {
    const providerTemplateId = `mock-tpl-${crypto.randomBytes(4).toString('hex')}`;
    const variables = ['name', 'company'];
    return {
      providerTemplateId,
      body: body || 'Hello ##name##, thank you for your interest in ##company##.',
      variables,
      name: name || `Test template ${providerTemplateId}`,
      senderId: senderId || null,
      dltTemplateId: dltTemplateId || null,
    };
  },

  async send(_credentials, { mobile }) {
    const requestId = `mock-${crypto.randomUUID()}`;
    sent.set(requestId, { mobile, at: Date.now() });
    return { requestId };
  },

  async sendBulk(_credentials, { recipients }) {
    const requestId = `mock-bulk-${crypto.randomUUID()}`;
    for (const r of recipients || []) {
      sent.set(`${requestId}-${r.mobile}`, { mobile: r.mobile, at: Date.now() });
    }
    return { requestId };
  },

  async fetchStatuses() {
    const now = Date.now();
    const results = [];
    for (const [requestId, item] of sent) {
      if (now - item.at < DELIVERY_DELAY_MS) continue;
      results.push({
        requestId,
        mobile: item.mobile,
        status: item.mobile.endsWith('0000') ? 'failed' : 'delivered',
        at: new Date(item.at + DELIVERY_DELAY_MS).toISOString(),
        detail: item.mobile.endsWith('0000') ? 'Test failure' : null,
      });
      sent.delete(requestId);
    }
    return results;
  },
};
