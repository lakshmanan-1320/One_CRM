/**
 * src/modules/sms/providers/msg91/msg91.provider.js
 *
 * MSG91 adapter implementing the SMS provider contract used by the SMS module:
 *   validateCredentials, getTemplate, send, fetchStatuses
 *
 * The template-details and logs responses are not fully specified in the MSG91
 * docs, so their parsers accept the common field spellings and ignore the rest.
 */

const client = require('./msg91.client');
const SmsProviderError = require('../smsProviderError');

const isoDate = (date) => date.toISOString().slice(0, 10);

/** Variables appear as ##name## in MSG91 templates and {#var#} in DLT text. */
function extractVariables(body) {
  const keys = new Set();
  for (const match of String(body || '').matchAll(/##\s*([A-Za-z0-9_]+)\s*##/g)) keys.add(match[1]);
  return [...keys];
}

function pickActiveVersion(versions) {
  const isActive = (v) => [v.is_active, v.isActive, v.active, v.status, v.default, v.is_default]
    .some((flag) => flag === true || flag === 1 || flag === '1');
  return versions.find(isActive) || versions[0];
}

function normalizeStatus(raw) {
  const value = String(raw ?? '').toLowerCase();
  if (!value) return null;
  if (/deliver/.test(value) && !/undeliver|not deliver/.test(value)) return 'delivered';
  if (/reject|ndnc|dnd|block|invalid|black/.test(value)) return 'rejected';
  if (/fail|undeliver|expire|error/.test(value)) return 'failed';
  // MSG91 numeric report codes: 1 = delivered, 2 = failed, 16 = rejected.
  if (value === '1') return 'delivered';
  if (value === '2') return 'failed';
  if (value === '16' || value === '9') return 'rejected';
  return null;
}

function findRows(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['data', 'logs', 'report', 'result', 'records']) {
    const value = body?.[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') {
      const nested = findRows(value);
      if (nested.length) return nested;
    }
  }
  return [];
}

module.exports = {
  key: 'msg91',
  name: 'MSG91',
  featureCode: 'comm_sms_msg91',
  fields: [
    { name: 'authKey', label: 'Auth key', type: 'secret', required: true,
      help: 'Found in MSG91 under your profile → Authkey.' },
  ],

  /** Read-only call that only succeeds with a valid auth key. */
  async validateCredentials({ authKey }) {
    const today = isoDate(new Date());
    await client.getAnalytics(authKey, { startDate: today, endDate: today });
    return { ok: true };
  },

  async getTemplate({ authKey }, templateId) {
    const body = await client.getTemplateVersions(authKey, templateId);
    const versions = findRows(body);
    if (!versions.length) {
      throw new SmsProviderError('This template was not found in the MSG91 account.', { code: 'TEMPLATE_NOT_FOUND' });
    }
    const version = pickActiveVersion(versions);
    const text = version.template || version.template_data || version.content || version.message || version.body || '';
    return {
      body: String(text),
      variables: extractVariables(text),
      name: version.template_name || version.name || null,
      senderId: version.sender_id || version.senderId || null,
      dltTemplateId: version.DLT_TE_ID || version.dlt_template_id || version.dltTemplateId || null,
    };
  },

  /**
   * Registers a new template directly with MSG91 via POST /api/v5/sms/addTemplate.
   * Returns the generated template_id from MSG91.
   */
  async createTemplate({ authKey }, { name, body, senderId, dltTemplateId }) {
    if (!body || !String(body).trim()) {
      throw new SmsProviderError('Template body cannot be empty.', { code: 'EMPTY_BODY' });
    }
    const templateName = name || `template_${Date.now()}`;
    const res = await client.addTemplate(authKey, {
      template: body,
      templateName,
      senderId: senderId || undefined,
      dltTemplateId: dltTemplateId || undefined,
      smsType: 'NORMAL',
    });

    const templateId = res?.data?.template_id || res?.template_id;
    if (!templateId) {
      throw new SmsProviderError('MSG91 created the template but returned no template ID.', {
        code: 'PROVIDER_NO_REFERENCE',
      });
    }

    return {
      providerTemplateId: String(templateId),
      body: String(body),
      variables: extractVariables(body),
      name: templateName,
      senderId: senderId || null,
      dltTemplateId: dltTemplateId || null,
    };
  },

  /** @returns {Promise<{ requestId: string }>} */
  async send({ authKey }, { templateId, mobile, variables }) {
    const body = await client.sendFlow(authKey, {
      templateId,
      recipients: [{ mobiles: mobile, ...(variables || {}) }],
    });
    const requestId = body?.message || body?.request_id || body?.requestId;
    if (!requestId) {
      throw new SmsProviderError('MSG91 accepted the request but returned no reference.', { code: 'PROVIDER_NO_REFERENCE' });
    }
    return { requestId: String(requestId) };
  },

  /**
   * Dispatches bulk SMS to multiple recipients in a single MSG91 Flow API call.
   * @param {{ authKey: string }} credentials
   * @param {{ templateId: string, recipients: Array<{ mobile: string, variables: Record<string, string> }> }} param1
   * @returns {Promise<{ requestId: string }>}
   */
  async sendBulk({ authKey }, { templateId, recipients }) {
    if (!Array.isArray(recipients) || recipients.length === 0) {
      throw new SmsProviderError('Recipients list cannot be empty.', { code: 'EMPTY_RECIPIENTS' });
    }

    const formattedRecipients = recipients.map((r) => ({
      mobiles: r.mobile,
      ...(r.variables || {}),
    }));

    const body = await client.sendFlow(authKey, {
      templateId,
      recipients: formattedRecipients,
    });

    const requestId = body?.message || body?.request_id || body?.requestId;
    if (!requestId) {
      throw new SmsProviderError('MSG91 accepted the bulk request but returned no reference.', {
        code: 'PROVIDER_NO_REFERENCE',
      });
    }
    return { requestId: String(requestId) };
  },

  /** Delivery results for the last 3 days (MSG91 log window). */
  async fetchStatuses({ authKey }) {
    const end = new Date();
    const start = new Date(end.getTime() - 2 * 24 * 60 * 60 * 1000);
    const body = await client.getLogs(authKey, { startDate: isoDate(start), endDate: isoDate(end) });
    return findRows(body).map((row) => ({
      requestId: String(row.requestId || row.request_id || row.reqId || row.requestID || ''),
      mobile: String(row.number || row.mobile || row.telNum || row.mobiles || '').replace(/\D/g, ''),
      status: normalizeStatus(row.status ?? row.deliveryStatus ?? row.report_status ?? row.description),
      at: row.deliveryTime || row.delivery_time || row.date || row.updatedAt || null,
      detail: row.description || row.failureReason || null,
    })).filter((row) => row.requestId && row.status);
  },

  // Exposed for unit tests.
  _internals: { extractVariables, normalizeStatus, findRows, pickActiveVersion },
};
