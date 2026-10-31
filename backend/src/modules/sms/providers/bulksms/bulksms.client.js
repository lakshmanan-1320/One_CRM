/**
 * src/modules/sms/providers/bulksms/bulksms.client.js
 *
 * REST client for BulkSMS JSON API v1 (https://www.bulksms.com/developer/json/v1/).
 * Uses HTTP Basic Authentication with API Tokens (tokenId as username, tokenSecret as password).
 */

const SmsProviderError = require('../smsProviderError');

const BASE_URL = (process.env.BULKSMS_BASE_URL || 'https://api.bulksms.com').replace(/\/$/, '') + '/v1';
const TIMEOUT_MS = Number(process.env.BULKSMS_TIMEOUT_MS) || 15000;

function basicAuthHeader(tokenId, tokenSecret) {
  const token = Buffer.from(`${tokenId || ''}:${tokenSecret || ''}`).toString('base64');
  return `Basic ${token}`;
}

async function request(method, path, { tokenId, tokenSecret, json, query }) {
  const url = new URL(`${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers = {
    accept: 'application/json',
    authorization: basicAuthHeader(tokenId, tokenSecret),
  };
  let body;
  if (json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(json);
  }

  let response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new SmsProviderError(`BulkSMS unreachable: ${err.message}`, {
      code: 'PROVIDER_UNREACHABLE',
      retryable: true,
      original: err,
    });
  }

  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (response.status === 401) {
    throw new SmsProviderError(
      parsed?.detail || parsed?.title || 'BulkSMS rejected the Token ID or Token Secret.',
      { code: 'INVALID_CREDENTIALS', status: 401, retryable: false }
    );
  }

  if (response.status === 403) {
    const isCredit = /credit/i.test(parsed?.type || parsed?.title || parsed?.detail || '');
    throw new SmsProviderError(
      parsed?.detail || parsed?.title || (isCredit ? 'Insufficient BulkSMS credits.' : 'BulkSMS account restricted.'),
      { code: isCredit ? 'INSUFFICIENT_CREDITS' : 'ACCOUNT_RESTRICTED', status: 403, retryable: false }
    );
  }

  if (response.status === 400 || response.status === 422) {
    throw new SmsProviderError(
      parsed?.detail || parsed?.title || 'BulkSMS rejected the request format or parameters.',
      { code: 'PROVIDER_REJECTED', status: response.status, retryable: false }
    );
  }

  if (response.status >= 500) {
    throw new SmsProviderError(
      `BulkSMS reported a temporary error (${response.status}).`,
      { code: 'PROVIDER_UNAVAILABLE', status: response.status, retryable: true }
    );
  }

  if (!response.ok) {
    throw new SmsProviderError(
      parsed?.detail || parsed?.title || `BulkSMS request failed (${response.status}).`,
      { code: 'PROVIDER_ERROR', status: response.status, retryable: response.status >= 500 }
    );
  }

  return parsed;
}

/** GET /profile — retrieves account details and validates API token */
function getProfile(tokenId, tokenSecret) {
  return request('GET', '/profile', { tokenId, tokenSecret });
}

/**
 * POST /messages — sends an SMS to one or more phone numbers.
 * @param {string} tokenId
 * @param {string} tokenSecret
 * @param {{ to: string|string[], body: string, from?: string, autoUnicode?: boolean }} payload
 */
function sendMessage(tokenId, tokenSecret, { to, body, from, autoUnicode = true }) {
  const submission = { to, body };
  if (from) submission.from = from;
  return request('POST', '/messages', {
    tokenId,
    tokenSecret,
    query: { 'auto-unicode': autoUnicode ? 'true' : 'false' },
    json: submission,
  });
}

/**
 * POST /messages — sends a batch of different messages in a single HTTP call.
 * @param {string} tokenId
 * @param {string} tokenSecret
 * @param {Array<{ to: string|string[], body: string, from?: string }>} messages
 */
function sendBatch(tokenId, tokenSecret, messages, { autoUnicode = true } = {}) {
  return request('POST', '/messages', {
    tokenId,
    tokenSecret,
    query: { 'auto-unicode': autoUnicode ? 'true' : 'false' },
    json: messages,
  });
}

/** GET /messages/:id — fetches a single sent message by ID */
function getMessage(tokenId, tokenSecret, messageId) {
  return request('GET', `/messages/${encodeURIComponent(messageId)}`, { tokenId, tokenSecret });
}

/**
 * GET /messages — retrieves recent sent message logs with delivery statuses.
 * @param {string} tokenId
 * @param {string} tokenSecret
 * @param {{ filter?: string, limit?: number, sortOrder?: 'ASCENDING'|'DESCENDING' }} options
 */
function getLogs(tokenId, tokenSecret, { filter = 'type=SENT', limit = 100, sortOrder = 'DESCENDING' } = {}) {
  return request('GET', '/messages', {
    tokenId,
    tokenSecret,
    query: { filter, limit, sortOrder },
  });
}

module.exports = {
  getProfile,
  sendMessage,
  sendBatch,
  getMessage,
  getLogs,
  _internals: { basicAuthHeader, BASE_URL },
};
