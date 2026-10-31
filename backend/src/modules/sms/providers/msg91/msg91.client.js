/**
 * src/modules/sms/providers/msg91/msg91.client.js
 *
 * Thin REST client for the MSG91 v5 SMS APIs (https://docs.msg91.com/sms).
 * HTTP only: no business rules. Every call authenticates with the `authkey`
 * header of the tenant's own MSG91 account.
 *
 * MSG91 sometimes reports failures with HTTP 200 (`{ error }`, `{ hasError: true }`,
 * `{ type: 'error' }`), so success is decided from the body, not only the status.
 */

const SmsProviderError = require('../smsProviderError');

const BASE_URL = (process.env.MSG91_BASE_URL || 'https://control.msg91.com').replace(/\/$/, '');
const TIMEOUT_MS = Number(process.env.MSG91_TIMEOUT_MS) || 15000;

function bodyError(body) {
  if (!body || typeof body !== 'object') return null;
  if (typeof body.error === 'string' && body.error) return body.error;
  if (body.hasError === true) return Array.isArray(body.errors) ? body.errors.join(', ') : String(body.errors || 'Request failed');
  if (body.type === 'error') return String(body.message || 'Request failed');
  if (body.status === 'fail' || body.status === 'error') return String(body.errors || body.message || 'Request failed');
  return null;
}

async function request(method, path, { authKey, query, json } = {}) {
  const url = new URL(`${BASE_URL}${path}`);
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        authkey: authKey,
        accept: 'application/json',
        ...(json ? { 'content-type': 'application/json' } : {}),
      },
      body: json ? JSON.stringify(json) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    const timedOut = err.name === 'AbortError';
    throw new SmsProviderError(timedOut ? 'MSG91 did not respond in time.' : `Could not reach MSG91: ${err.message}`, {
      code: timedOut ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNREACHABLE',
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (_) { body = { raw: text }; }

  if (response.status === 401 || response.status === 403) {
    throw new SmsProviderError('MSG91 rejected the auth key.', { code: 'INVALID_CREDENTIALS', status: response.status });
  }
  if (response.status >= 500 || response.status === 429) {
    throw new SmsProviderError(`MSG91 is temporarily unavailable (HTTP ${response.status}).`, {
      code: 'PROVIDER_UNAVAILABLE', retryable: true, status: response.status,
    });
  }
  const error = !response.ok ? (bodyError(body) || `HTTP ${response.status}`) : bodyError(body);
  if (error) {
    const unauthorized = /unauthori[sz]ed|invalid auth|authkey/i.test(error);
    throw new SmsProviderError(unauthorized ? 'MSG91 rejected the auth key.' : error, {
      code: unauthorized ? 'INVALID_CREDENTIALS' : 'PROVIDER_REJECTED',
      status: response.status,
    });
  }
  return body;
}

/** POST /api/v5/sms/addTemplate — create a new flow template in MSG91. */
function addTemplate(authKey, { template, templateName, senderId, dltTemplateId, smsType = 'NORMAL' }) {
  return request('POST', '/api/v5/sms/addTemplate', {
    authKey,
    json: {
      template,
      template_name: templateName,
      sender_id: senderId,
      dlt_template_id: dltTemplateId || undefined,
      smsType,
    },
  });
}

/** POST /api/v5/flow — send a template SMS to one or more recipients. */
function sendFlow(authKey, { templateId, recipients, shortUrl = false }) {
  return request('POST', '/api/v5/flow', {
    authKey,
    json: {
      template_id: templateId,
      short_url: shortUrl ? '1' : '0',
      realTimeResponse: '1',
      recipients,
    },
  });
}

/** POST /api/v5/sms/getTemplateVersions — template content and versions. */
function getTemplateVersions(authKey, templateId) {
  return request('POST', '/api/v5/sms/getTemplateVersions', { authKey, json: { template_id: templateId } });
}

/** GET /api/v5/report/analytics/p/sms — aggregated counts (range <= 31 days). */
function getAnalytics(authKey, { startDate, endDate }) {
  return request('GET', '/api/v5/report/analytics/p/sms', { authKey, query: { startDate, endDate } });
}

/** POST /api/v5/report/logs/p/sms — per-message logs (range <= 3 days). */
function getLogs(authKey, { startDate, endDate }) {
  return request('POST', '/api/v5/report/logs/p/sms', { authKey, query: { startDate, endDate } });
}

module.exports = { addTemplate, sendFlow, getTemplateVersions, getAnalytics, getLogs, bodyError };
