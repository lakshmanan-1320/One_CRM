/**
 * backend/src/modules/crm/integrations/adapters/WebhookAdapter.js
 *
 * Provider adapter for signed incoming webhooks.
 * Enforces:
 *   - HMAC-SHA256 signature verification over RAW request body
 *   - Timestamp freshness / replay protection window
 *   - Dynamic field mapping
 */

const crypto = require('crypto');
const BaseAdapter = require('./BaseAdapter');
const { verifyHmacSignature } = require('../../../../common/utils/integrationCrypto');

class WebhookAdapter extends BaseAdapter {
  constructor(definition) {
    super(definition);
    this.toleranceSeconds = parseInt(process.env.WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS, 10) || 300; // 5 mins
  }

  async verify(req, integration, secrets) {
    // 1. Secret requirement
    if (!secrets || !secrets.signingSecret) {
      return {
        valid: false,
        errorCode: 'SIGNING_SECRET_NOT_CONFIGURED',
        error: 'Signing secret is not configured for this webhook integration'
      };
    }

    // 2. Timestamp replay protection
    const timestampHeader = req.headers['x-webhook-timestamp'] || req.headers['x-signature-timestamp'] || req.headers['x-onecrm-timestamp'];
    if (timestampHeader) {
      const tsNum = parseInt(timestampHeader, 10);
      const nowSec = Math.floor(Date.now() / 1000);
      // If timestamp is in milliseconds, convert
      const cleanTs = tsNum > 1000000000000 ? Math.floor(tsNum / 1000) : tsNum;
      if (isNaN(cleanTs) || Math.abs(nowSec - cleanTs) > this.toleranceSeconds) {
        return {
          valid: false,
          errorCode: 'TIMESTAMP_OUT_OF_TOLERANCE',
          error: `Webhook timestamp is outside the allowed tolerance window of ${this.toleranceSeconds}s`
        };
      }
    }

    // 3. HMAC signature verification over RAW body
    const signature = req.headers['x-webhook-signature'] || req.headers['x-hub-signature-256'] || req.headers['x-signature'] || req.headers['x-onecrm-signature'];
    if (!signature) {
      return {
        valid: false,
        errorCode: 'SIGNATURE_MISSING',
        error: 'Missing required webhook signature header (X-Webhook-Signature)'
      };
    }

    const rawBody = req.rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

    // Verify with active signing secret
    let isValid = verifyHmacSignature(rawBody, signature, secrets.signingSecret);

    // If invalid, check if rotated secret has an unexpired previous secret (grace period)
    if (!isValid && secrets.previousSecret && secrets.previousExpiresAt) {
      if (new Date(secrets.previousExpiresAt).getTime() > Date.now()) {
        isValid = verifyHmacSignature(rawBody, signature, secrets.previousSecret);
      }
    }

    if (!isValid) {
      return {
        valid: false,
        errorCode: 'SIGNATURE_VERIFICATION_FAILED',
        error: 'Webhook HMAC-SHA256 signature verification failed'
      };
    }

    return { valid: true };
  }

  async normalize(req, integration) {
    const raw = typeof req.body === 'object' && req.body !== null ? req.body : {};

    // Determine idempotency key
    const headerKey = req.headers['x-webhook-id'] || req.headers['x-idempotency-key'] || req.headers['x-event-id'];
    const bodyKey = raw.idempotency_key || raw.event_id || raw.eventId || raw.id;
    const contentHash = crypto
      .createHash('sha256')
      .update(req.rawBody || JSON.stringify(raw))
      .digest('hex');
    const idempotencyKey = String(headerKey || bodyKey || `wh_${contentHash}`).slice(0, 120);

    // Field mapping
    const mapping = integration.field_mapping || {};
    const mapped = {};
    for (const [sourceKey, targetKey] of Object.entries(mapping)) {
      if (raw[sourceKey] !== undefined) {
        mapped[targetKey] = raw[sourceKey];
      }
    }

    const fields = { ...raw, ...mapped };

    return {
      fields,
      idempotencyKey,
      externalId: String(bodyKey || raw.lead_id || raw.external_id || '').slice(0, 255) || null,
      sourceDetails: {
        provider: 'webhook',
        ip: req.ip || null,
        userAgent: req.headers['user-agent'] || null,
        timestamp: req.headers['x-webhook-timestamp'] || null
      }
    };
  }
}

module.exports = WebhookAdapter;
