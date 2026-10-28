/**
 * src/modules/sms/providers/smsProviderError.js
 *
 * Error raised by SMS provider adapters. `retryable` tells the outbox worker
 * whether another attempt can help (network/5xx) or not (bad key/template).
 */

class SmsProviderError extends Error {
  constructor(message, { code = 'SMS_PROVIDER_ERROR', retryable = false, status = null } = {}) {
    super(message);
    this.name = 'SmsProviderError';
    this.code = code;
    this.retryable = retryable;
    this.providerStatus = status;
  }
}

module.exports = SmsProviderError;
