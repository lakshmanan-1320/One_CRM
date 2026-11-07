/**
 * backend/src/modules/crm/integrations/adapters/WebsiteFormAdapter.js
 *
 * Provider adapter for Website Form Intake.
 * Enforces:
 *   - Origin / Referer against integration.allowed_domains
 *   - Honeypot verification (rejects bots filling hidden honeypot fields)
 *   - Payload normalization to form fields
 */

const crypto = require('crypto');
const BaseAdapter = require('./BaseAdapter');

class WebsiteFormAdapter extends BaseAdapter {
  constructor(definition) {
    super(definition);
  }

  async verify(req, integration) {
    // 1. Honeypot check
    const body = req.body || {};
    const honeypotVal = body._hp || body.website_hp || body.company_fax || body.bot_trap;
    if (honeypotVal && String(honeypotVal).trim() !== '') {
      return {
        valid: false,
        errorCode: 'HONEYPOT_TRIGGERED',
        error: 'Inbound submission flagged as automated spam'
      };
    }

    // 1b. Real Server-Side CAPTCHA verification (Turnstile, reCAPTCHA, hCaptcha)
    const { verifyCaptcha } = require('../utils/captchaVerifier');
    const captchaToken = body['cf-turnstile-response'] || body['g-recaptcha-response'] || body['h-captcha-response'] || body.captcha_token;

    if (integration.config?.captchaRequired && !captchaToken) {
      return {
        valid: false,
        errorCode: 'CAPTCHA_REQUIRED',
        error: 'CAPTCHA verification token is required for this form'
      };
    }

    if (captchaToken) {
      const captchaResult = await verifyCaptcha(body, req.ip);
      if (!captchaResult.skipped && !captchaResult.valid) {
        return {
          valid: false,
          errorCode: captchaResult.errorCode || 'CAPTCHA_VERIFICATION_FAILED',
          error: captchaResult.error || 'CAPTCHA verification failed'
        };
      }
    }

    // 2. Origin / Referer check
    const origin = req.headers.origin || req.headers.referer;
    const allowServerSide = Boolean(integration.config?.allowServerSidePosts);
    if (!origin && !allowServerSide) {
      return {
        valid: false,
        errorCode: 'ORIGIN_REQUIRED',
        error: 'Missing Origin or Referer header for website form intake (server-side POST disabled)'
      };
    }

    const allowed = Array.isArray(integration.allowed_domains) ? integration.allowed_domains : [];
    if (allowed.length > 0 && origin) {
      let reqHost = '';
      try {
        const u = new URL(origin.startsWith('http') ? origin : `https://${origin}`);
        reqHost = u.hostname.toLowerCase();
      } catch {
        return {
          valid: false,
          errorCode: 'INVALID_ORIGIN_HEADER',
          error: 'Malformed Origin or Referer header'
        };
      }

      const isAllowed = allowed.some((d) => {
        const normD = d.toLowerCase().trim().replace(/^https?:\/\//, '').split('/')[0];
        return reqHost === normD || reqHost.endsWith(`.${normD}`);
      });

      if (!isAllowed) {
        return {
          valid: false,
          errorCode: 'ORIGIN_NOT_ALLOWED',
          error: `Origin '${reqHost}' is not in the allowed domains list for this integration`
        };
      }
    }

    return { valid: true };
  }

  async normalize(req, integration) {
    const raw = { ...(req.body || {}) };
    delete raw._hp;
    delete raw.website_hp;
    delete raw.company_fax;
    delete raw.bot_trap;
    delete raw['cf-turnstile-response'];
    delete raw['g-recaptcha-response'];
    delete raw['h-captcha-response'];
    delete raw.captcha_token;
    delete raw.turnstile_token;
    delete raw.recaptcha_token;
    delete raw.hcaptcha_token;

    // Idempotency key from client or generated from content hash
    const clientKey = req.headers['x-idempotency-key'] || raw.idempotency_key || raw._idempotency_key;
    const contentHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(raw) + (req.ip || ''))
      .digest('hex');
    const idempotencyKey = String(clientKey || `wf_${contentHash}`).slice(0, 120);

    // Apply integration.field_mapping: mapping maps source_field -> target_field
    const mapping = integration.field_mapping || {};
    const mapped = {};
    for (const [sourceKey, targetKey] of Object.entries(mapping)) {
      if (raw[sourceKey] !== undefined) {
        mapped[targetKey] = raw[sourceKey];
      }
    }

    // Merge mapped fields with raw fields (mapped takes precedence)
    const fields = { ...raw, ...mapped };

    return {
      fields,
      idempotencyKey,
      externalId: raw.form_id || raw.submission_id || null,
      sourceDetails: {
        origin: req.headers.origin || req.headers.referer || null,
        userAgent: req.headers['user-agent'] || null
      }
    };
  }
}

module.exports = WebsiteFormAdapter;
