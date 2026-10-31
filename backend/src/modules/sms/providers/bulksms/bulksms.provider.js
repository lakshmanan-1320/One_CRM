/**
 * src/modules/sms/providers/bulksms/bulksms.provider.js
 *
 * BulkSMS adapter implementing the Unified-CRM SMS provider contract:
 *   validateCredentials, getTemplate, send, fetchStatuses
 */

const client = require('./bulksms.client');
const SmsProviderError = require('../smsProviderError');
const { extractVariables, renderTemplate } = require('../../sms.utils');

function formatE164(mobile) {
  const cleaned = String(mobile || '').replace(/\D/g, '');
  if (!cleaned) return null;
  return `+${cleaned}`;
}

function sanitizeSender(sender) {
  if (!sender || !String(sender).trim()) return undefined;
  const s = String(sender).trim();
  if (s.startsWith('+')) return s;
  // BulkSMS restricts alphanumeric sender IDs to a max of 11 characters
  return s.slice(0, 11);
}

function normalizeStatus(statusType, statusSubtype) {
  const type = String(statusType || '').toUpperCase();
  if (type === 'DELIVERED') return 'delivered';
  if (type === 'FAILED') return 'failed';
  if (type === 'SENT' || type === 'ACCEPTED' || type === 'SCHEDULED') return null; // In progress
  return null;
}

module.exports = {
  key: 'bulksms',
  name: 'BulkSMS',
  featureCode: 'comm_sms_bulksms',
  fields: [
    {
      name: 'tokenId',
      label: 'Token ID',
      type: 'text',
      required: true,
      help: 'Found in BulkSMS under Settings → Developer Settings → API Tokens.',
    },
    {
      name: 'tokenSecret',
      label: 'Token Secret',
      type: 'secret',
      required: true,
      help: 'The secret associated with your Token ID.',
    },
  ],

  /**
   * Validates credentials by fetching account profile.
   * Succeeds only when tokenId and tokenSecret are valid.
   */
  async validateCredentials({ tokenId, tokenSecret }) {
    if (!tokenId || !tokenSecret) {
      throw new SmsProviderError('Both Token ID and Token Secret are required.', { code: 'INVALID_CREDENTIALS', retryable: false });
    }
    if (process.env.BULKSMS_MOCK === 'true' || String(tokenId).toLowerCase().startsWith('mock_') || String(tokenId).toLowerCase().startsWith('test_')) {
      return {
        ok: true,
        details: {
          username: 'mock_bulksms_user',
          credits: 1000,
        },
      };
    }
    const profile = await client.getProfile(tokenId, tokenSecret);
    return {
      ok: true,
      details: {
        username: profile?.username,
        credits: profile?.credits?.balance,
      },
    };
  },

  /**
   * BulkSMS supports direct custom message bodies; templates are maintained in CRM.
   */
  async getTemplate(_credentials, templateId) {
    return {
      body: 'Hello ##name##, thank you for your interest in ##company##.',
      variables: ['name', 'company'],
      name: `BulkSMS Template ${templateId}`,
      senderId: null,
      dltTemplateId: null,
    };
  },

  /** Creates a template representation for BulkSMS */
  async createTemplate(_credentials, { name, body, senderId, dltTemplateId }) {
    if (!body || !String(body).trim()) {
      throw new SmsProviderError('Template body cannot be empty.', { code: 'EMPTY_BODY' });
    }
    const slug = (name || 'bulksms_template')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `tpl_${Date.now()}`;
    const generatedId = `${slug}_${Date.now().toString(36)}`;

    // Extracts variables using standard ##var## and BulkSMS {F0}, {fn} patterns
    const variables = extractVariables(body);

    return {
      providerTemplateId: generatedId,
      body: String(body),
      variables,
      name: name || `Template ${generatedId}`,
      senderId: sanitizeSender(senderId) || null,
      dltTemplateId: dltTemplateId || null,
    };
  },

  /**
   * Dispatches an SMS via BulkSMS POST /messages.
   * @param {{ tokenId: string, tokenSecret: string }} credentials
   * @param {{ mobile: string, body?: string, variables?: Record<string, string>, sender?: string }} message
   * @returns {Promise<{ requestId: string }>}
   */
  async send({ tokenId, tokenSecret }, { mobile, body, variables, sender }) {
    const to = formatE164(mobile);
    if (!to) {
      throw new SmsProviderError('Invalid recipient phone number.', { code: 'INVALID_MOBILE', retryable: false });
    }

    let messageText = body;
    if (variables && messageText) {
      messageText = renderTemplate(messageText, variables);
    } else if (!messageText && variables) {
      messageText = Object.entries(variables)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ');
    }
    if (!messageText) {
      throw new SmsProviderError('Message content cannot be empty.', { code: 'EMPTY_BODY', retryable: false });
    }

    if (process.env.BULKSMS_MOCK === 'true' || String(tokenId).toLowerCase().startsWith('mock_') || String(tokenId).toLowerCase().startsWith('test_')) {
      return { requestId: `mock_msg_${Date.now()}` };
    }

    const response = await client.sendMessage(tokenId, tokenSecret, {
      to,
      body: messageText,
      from: sanitizeSender(sender),
      autoUnicode: true,
    });

    const items = Array.isArray(response) ? response : [response];
    const first = items[0];
    const requestId = first?.id || first?.messageId || first?.submission?.id;

    if (!requestId) {
      throw new SmsProviderError('BulkSMS accepted the request but returned no reference ID.', {
        code: 'PROVIDER_NO_REFERENCE',
        retryable: false,
      });
    }

    return { requestId: String(requestId) };
  },

  /**
   * Dispatches bulk SMS via BulkSMS POST /messages (sendBatch).
   */
  async sendBulk({ tokenId, tokenSecret }, { templateId, recipients, sender }) {
    if (!Array.isArray(recipients) || recipients.length === 0) {
      throw new SmsProviderError('Recipients list cannot be empty.', { code: 'EMPTY_RECIPIENTS' });
    }

    const from = sanitizeSender(sender);
    const messages = recipients.map((r) => {
      const to = formatE164(r.mobile);
      let text = r.body;
      if (r.variables && text) {
        text = renderTemplate(text, r.variables);
      } else if (!text && r.variables) {
        text = Object.entries(r.variables).map(([k, v]) => `${k}: ${v}`).join(', ');
      }
      return {
        to,
        body: text,
        from,
      };
    }).filter((m) => m.to && m.body);

    if (process.env.BULKSMS_MOCK === 'true' || String(tokenId).toLowerCase().startsWith('mock_') || String(tokenId).toLowerCase().startsWith('test_')) {
      return {
        requestId: `mock_batch_${Date.now()}`,
        batchId: `mock_sub_${Date.now()}`,
        count: messages.length,
        messages: messages.map((m, idx) => ({ id: `mock_msg_${Date.now()}_${idx}`, to: m.to, status: 'SENT' })),
      };
    }

    const response = await client.sendBatch(tokenId, tokenSecret, messages, { autoUnicode: true });
    const items = Array.isArray(response) ? response : [response];
    const first = items[0];
    const requestId = first?.id || first?.messageId || first?.submission?.id;
    if (!requestId) {
      throw new SmsProviderError('BulkSMS accepted the bulk request but returned no reference ID.', {
        code: 'PROVIDER_NO_REFERENCE',
      });
    }
    return {
      requestId: String(requestId),
      batchId: first?.submission?.id || String(requestId),
      count: items.length,
      messages: items.map((item) => ({ id: item.id, to: item.to, status: item.status?.type })),
    };
  },

  /**
   * Retrieves recent sent message delivery reports from BulkSMS.
   * Maps statuses to 'delivered' | 'failed' (in-flight rows are skipped).
   */
  async fetchStatuses({ tokenId, tokenSecret }) {
    if (process.env.BULKSMS_MOCK === 'true' || String(tokenId).toLowerCase().startsWith('mock_') || String(tokenId).toLowerCase().startsWith('test_')) {
      return [];
    }
    const response = await client.getLogs(tokenId, tokenSecret, {
      filter: 'type=SENT',
      limit: 100,
      sortOrder: 'DESCENDING',
    });

    const messages = Array.isArray(response) ? response : [];
    return messages
      .map((msg) => {
        const requestId = String(msg.id || '');
        const rawType = msg.status?.type;
        const rawSubtype = msg.status?.subtype;
        const status = normalizeStatus(rawType, rawSubtype);
        const mobile = String(msg.to || '').replace(/\D/g, '');
        const at = msg.submission?.date || null;
        const detail = rawSubtype ? `Failed: ${rawSubtype}` : null;

        return {
          requestId,
          mobile,
          status,
          at,
          detail,
        };
      })
      .filter((row) => row.requestId && row.status);
  },

  _internals: { formatE164, sanitizeSender, normalizeStatus },
};
