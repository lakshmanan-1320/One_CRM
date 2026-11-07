/**
 * backend/src/modules/crm/integrations/adapters/MetaLeadAdsAdapter.js
 *
 * Provider adapter for Meta Lead Ads ingestion (Release 2 - Phase R4).
 *
 * Flow:
 *   1. Webhook Handshake: GET /api/v1/public/integrations/meta/webhook
 *      - Timing-safe check of hub.mode and hub.verify_token
 *      - Responds with hub.challenge
 *   2. Webhook Ingestion: POST /api/v1/public/integrations/meta/webhook
 *      - Timing-safe HMAC-SHA256 verification of X-Hub-Signature-256 using platform META_APP_SECRET
 *      - Multi-tenant routing: looks up tenant & integration via provider_account_lookup (page_id)
 *      - Calls Meta Graph API to fetch leadgen payload using tenant's page access token
 *      - Field mapping, idempotency on leadgen_id, source attribution
 */

const crypto = require('crypto');
const BaseAdapter = require('./BaseAdapter');

class MetaLeadAdsAdapter extends BaseAdapter {
  constructor(definition) {
    super(definition);
    this.graphApiVersion = process.env.META_GRAPH_API_VERSION || 'v19.0';
    this.graphApiBase = process.env.META_GRAPH_API_BASE || 'https://graph.facebook.com';
  }

  /**
   * Verifies the initial GET challenge handshake from Meta webhook verification.
   *
   * @param {string} mode - hub.mode ('subscribe')
   * @param {string} verifyToken - hub.verify_token
   * @param {string} challenge - hub.challenge
   * @param {string} [expectedToken] - Platform verify token from env
   * @returns {{ valid: boolean, challenge?: string, error?: string }}
   */
  static verifyWebhookChallenge(mode, verifyToken, challenge, expectedToken) {
    const platformToken = expectedToken || process.env.META_WEBHOOK_VERIFY_TOKEN || 'meta_default_verify_token';
    if (!mode || mode !== 'subscribe') {
      return { valid: false, error: 'Invalid hub.mode' };
    }
    if (!verifyToken || typeof verifyToken !== 'string') {
      return { valid: false, error: 'Missing hub.verify_token' };
    }

    try {
      const a = Buffer.from(verifyToken, 'utf8');
      const b = Buffer.from(platformToken, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { valid: false, error: 'Verify token mismatch' };
      }
      return { valid: true, challenge };
    } catch {
      return { valid: false, error: 'Verification failed' };
    }
  }

  /**
   * Verifies the timing-safe HMAC-SHA256 signature from Meta webhook POST delivery.
   *
   * @param {string|Buffer} rawBody - The unparsed request body string or buffer
   * @param {string} signatureHeader - The X-Hub-Signature-256 header (format: sha256=<hex>)
   * @param {string} [appSecret] - Platform Meta App Secret
   * @returns {{ valid: boolean, error?: string }}
   */
  static verifySignature(rawBody, signatureHeader, appSecret) {
    const secret = appSecret || process.env.META_APP_SECRET;
    if (!secret) {
      return { valid: false, error: 'Platform META_APP_SECRET is not configured' };
    }
    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return { valid: false, error: 'Missing or malformed X-Hub-Signature-256 header' };
    }

    const expectedSignature = signatureHeader.slice(7).trim();
    const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody || '', 'utf8');
    const computedSignature = crypto
      .createHmac('sha256', secret)
      .update(bodyBuffer)
      .digest('hex');

    try {
      const sigA = Buffer.from(expectedSignature, 'utf8');
      const sigB = Buffer.from(computedSignature, 'utf8');
      if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
        return { valid: false, error: 'HMAC signature mismatch' };
      }
      return { valid: true };
    } catch {
      return { valid: false, error: 'Signature verification failed' };
    }
  }

  /**
   * Fetches real lead details from the Meta Graph API given leadgen_id and a valid page access token.
   *
   * @param {string} leadgenId - Meta leadgen ID
   * @param {string} pageAccessToken - Decrypted page access token
   * @param {object} [fetchImpl] - Optional dependency injection for testing
   * @returns {Promise<{ id: string, created_time: string, field_data: Array<{ name: string, values: string[] }> }>}
   */
  async fetchLeadData(leadgenId, pageAccessToken, fetchImpl = global.fetch) {
    if (!leadgenId) throw new Error('Missing leadgen_id');
    if (!pageAccessToken) throw new Error('Missing page access token');

    const url = `${this.graphApiBase}/${this.graphApiVersion}/${leadgenId}?access_token=${encodeURIComponent(pageAccessToken)}`;
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`Meta Graph API error (${response.status}): ${errBody}`);
    }

    return await response.json();
  }

  /**
   * Normalizes Meta Leadgen Graph API payload to standard CRM lead attributes.
   *
   * @param {object} rawLead - Object returned from Graph API ({ id, field_data, created_time })
   * @param {object} [integration] - Tenant integration record with field_mapping
   * @param {object} [eventMetadata] - Additional metadata from webhook event ({ page_id, form_id, ad_id })
   * @returns {{ fields: object, idempotencyKey: string, externalId: string, sourceDetails: object }}
   */
  static normalizeLead(rawLead, integration = {}, eventMetadata = {}) {
    const rawFields = {};
    if (Array.isArray(rawLead.field_data)) {
      for (const item of rawLead.field_data) {
        if (!item.name) continue;
        const val = Array.isArray(item.values) ? item.values[0] : item.values;
        rawFields[item.name] = val !== undefined && val !== null ? String(val).trim() : '';
      }
    }

    const fieldMapping = integration.field_mapping || {};
    const normalized = {
      name: '',
      email: '',
      phone: '',
      companyName: '',
      businessType: 'B2C',
      notes: '',
      customFields: {}
    };

    // Apply explicit mappings or sensible defaults
    for (const [key, value] of Object.entries(rawFields)) {
      const mappedTarget = fieldMapping[key] || key;
      const lowerTarget = mappedTarget.toLowerCase();

      if (['name', 'full_name', 'fullname', 'contact_name'].includes(lowerTarget)) {
        normalized.name = normalized.name || value;
      } else if (['first_name', 'firstname'].includes(lowerTarget)) {
        normalized.firstName = value;
      } else if (['last_name', 'lastname'].includes(lowerTarget)) {
        normalized.lastName = value;
      } else if (['email', 'email_address'].includes(lowerTarget)) {
        normalized.email = normalized.email || value;
      } else if (['phone', 'phone_number', 'mobile', 'cell'].includes(lowerTarget)) {
        normalized.phone = normalized.phone || value;
      } else if (['company_name', 'company', 'organization'].includes(lowerTarget)) {
        normalized.companyName = value;
        normalized.businessType = 'B2B';
      } else if (['notes', 'message', 'comment'].includes(lowerTarget)) {
        normalized.notes = value;
      } else {
        normalized.customFields[mappedTarget] = value;
      }
    }

    if (!normalized.name && (normalized.firstName || normalized.lastName)) {
      normalized.name = [normalized.firstName, normalized.lastName].filter(Boolean).join(' ');
    }
    delete normalized.firstName;
    delete normalized.lastName;

    const sourceDetails = {
      provider: 'meta_lead_ads',
      leadgen_id: rawLead.id,
      page_id: eventMetadata.page_id || null,
      form_id: eventMetadata.form_id || null,
      ad_id: eventMetadata.ad_id || null,
      adgroup_id: eventMetadata.adgroup_id || null,
      created_time: rawLead.created_time || null
    };

    return {
      fields: normalized,
      idempotencyKey: `meta_${rawLead.id}`,
      externalId: String(rawLead.id),
      sourceDetails
    };
  }
}

module.exports = MetaLeadAdsAdapter;
