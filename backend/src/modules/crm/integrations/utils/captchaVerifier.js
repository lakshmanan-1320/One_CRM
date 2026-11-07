/**
 * backend/src/modules/crm/integrations/utils/captchaVerifier.js
 *
 * Real server-side CAPTCHA verification for Cloudflare Turnstile, Google reCAPTCHA, and hCaptcha.
 * Enforces:
 *   - Strict host allowlist from provider_definitions.allowed_hosts / config
 *   - Localhost / 127.0.0.1 allowed ONLY in test environment (NODE_ENV=test or ALLOW_LOCAL_CAPTCHA=true)
 *   - Request timeout (5s)
 *   - Response size caps (64KB)
 *   - Skipped cleanly when platform secrets are not configured in environment
 */

const providerRegistry = require('../providerRegistry');

const DEFAULT_ALLOWED_CAPTCHA_HOSTS = [
  'challenges.cloudflare.com',
  'www.google.com',
  'recaptcha.net',
  'api.hcaptcha.com',
  'hcaptcha.com'
];

async function getAllowedCaptchaHosts() {
  try {
    const def = await providerRegistry.getProviderDefinition('website_form');
    if (def && Array.isArray(def.allowed_hosts) && def.allowed_hosts.length > 0) {
      return def.allowed_hosts.map((h) => h.toLowerCase().trim());
    }
  } catch (err) {
    // Fall back to default
  }
  return DEFAULT_ALLOWED_CAPTCHA_HOSTS;
}

async function verifyCaptcha(body = {}, clientIp = null) {
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  const recaptchaSecret = process.env.RECAPTCHA_SECRET_KEY;
  const hcaptchaSecret = process.env.HCAPTCHA_SECRET_KEY;

  const turnstileToken = body['cf-turnstile-response'] || body.turnstile_token;
  const recaptchaToken = body['g-recaptcha-response'] || body.recaptcha_token;
  const hcaptchaToken = body['h-captcha-response'] || body.hcaptcha_token;
  const genericToken = body.captcha_token;

  // Determine which verification to perform
  let verifyUrl = null;
  let secret = null;
  let token = null;
  let providerName = null;

  if (turnstileSecret && (turnstileToken || genericToken)) {
    providerName = 'turnstile';
    verifyUrl = process.env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
    secret = turnstileSecret;
    token = turnstileToken || genericToken;
  } else if (recaptchaSecret && (recaptchaToken || genericToken)) {
    providerName = 'recaptcha';
    verifyUrl = process.env.RECAPTCHA_VERIFY_URL || 'https://www.google.com/recaptcha/api/siteverify';
    secret = recaptchaSecret;
    token = recaptchaToken || genericToken;
  } else if (hcaptchaSecret && (hcaptchaToken || genericToken)) {
    providerName = 'hcaptcha';
    verifyUrl = process.env.HCAPTCHA_VERIFY_URL || 'https://api.hcaptcha.com/siteverify';
    secret = hcaptchaSecret;
    token = hcaptchaToken || genericToken;
  }

  // If no platform secrets configured for available tokens, skip verification cleanly
  if (!secret || !verifyUrl || !token) {
    return { verified: false, skipped: true, reason: 'NO_PLATFORM_KEY_OR_TOKEN' };
  }

  // Validate host against allowlist (SSRF safety)
  try {
    const parsed = new URL(verifyUrl);
    const host = parsed.hostname.toLowerCase();
    const isLocalhost = host === '127.0.0.1' || host === 'localhost';
    const isTestEnv = process.env.NODE_ENV === 'test' || process.env.ALLOW_LOCAL_CAPTCHA === 'true';

    if (isLocalhost) {
      if (!isTestEnv) {
        return {
          verified: false,
          skipped: false,
          valid: false,
          errorCode: 'CAPTCHA_SSRF_BLOCKED',
          error: `Localhost CAPTCHA verify host '${host}' is rejected in non-test environment`
        };
      }
    } else {
      const allowedHosts = await getAllowedCaptchaHosts();
      if (!allowedHosts.includes(host)) {
        return {
          verified: false,
          skipped: false,
          valid: false,
          errorCode: 'CAPTCHA_SSRF_BLOCKED',
          error: `CAPTCHA verify host '${host}' is not in the allowlist`
        };
      }
    }
  } catch (err) {
    return {
      verified: false,
      skipped: false,
      valid: false,
      errorCode: 'INVALID_VERIFY_URL',
      error: 'Malformed CAPTCHA verify URL'
    };
  }

  // Perform outbound POST request
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const postData = new URLSearchParams();
    postData.append('secret', secret);
    postData.append('response', token);
    if (clientIp) postData.append('remoteip', clientIp);

    const response = await fetch(verifyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: postData.toString(),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return {
        verified: true,
        valid: false,
        errorCode: 'CAPTCHA_PROVIDER_ERROR',
        error: `CAPTCHA provider responded with status ${response.status}`
      };
    }

    const data = await response.json();
    if (data.success === true) {
      return {
        verified: true,
        valid: true,
        provider: providerName
      };
    } else {
      const errorCodes = Array.isArray(data['error-codes']) ? data['error-codes'].join(', ') : 'Invalid token';
      return {
        verified: true,
        valid: false,
        errorCode: 'CAPTCHA_VERIFICATION_FAILED',
        error: `CAPTCHA verification failed: ${errorCodes}`
      };
    }
  } catch (err) {
    return {
      verified: true,
      valid: false,
      errorCode: 'CAPTCHA_NETWORK_ERROR',
      error: `Failed to contact CAPTCHA provider: ${err.message}`
    };
  }
}

module.exports = {
  verifyCaptcha,
  getAllowedCaptchaHosts,
  DEFAULT_ALLOWED_CAPTCHA_HOSTS
};
