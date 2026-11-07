/**
 * backend/src/modules/crm/integrations/adapters/BaseAdapter.js
 *
 * Base class for all integration provider adapters.
 */

class BaseAdapter {
  constructor(definition) {
    this.code = definition.provider_code;
    this.name = definition.name;
    this.category = definition.category;
    this.capabilities = definition.capabilities || [];
    this.authType = definition.auth_type;
    this.release = definition.release || 1;
    this.defaultEnabled = Boolean(definition.default_enabled);
  }

  /**
   * Verify inbound request authenticity (signatures, timestamps, origins, honeypots).
   * @param {object} req - Express request
   * @param {object} integration - Tenant integration record
   * @param {object} [secrets] - Decrypted secrets
   * @returns {Promise<{ valid: boolean, error?: string, errorCode?: string }>}
   */
  async verify(req, integration, secrets) {
    return { valid: true };
  }

  /**
   * Normalize inbound payload to standard lead fields.
   * @param {object} req - Express request
   * @param {object} integration - Tenant integration record
   * @returns {Promise<{ fields: object, idempotencyKey: string, externalId?: string, sourceDetails?: object }>}
   */
  async normalize(req, integration) {
    throw new Error(`normalize() not implemented for provider ${this.code}`);
  }
}

module.exports = BaseAdapter;
