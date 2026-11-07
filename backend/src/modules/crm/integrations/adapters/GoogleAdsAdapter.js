/**
 * backend/src/modules/crm/integrations/adapters/GoogleAdsAdapter.js
 *
 * Provider adapter for Google Ads Lead Form webhook ingestion (Release 2 - Phase R5).
 *
 * Requirements:
 *   1. Ingestion endpoint: POST /api/v1/public/integrations/google-ads/:publicKey
 *   2. Timing-safe verification of google_key payload property against encrypted integration key
 *   3. Standard user_column_data normalization (FULL_NAME, EMAIL, PHONE_NUMBER, COMPANY_NAME, etc.)
 *   4. Attribution preservation: gclid, campaign_id, form_id stored in source_details
 *   5. Full support for Google Ads test leads (is_test: true) advancing status to 'verified' without lead creation
 */

const crypto = require('crypto');
const BaseAdapter = require('./BaseAdapter');

class GoogleAdsAdapter extends BaseAdapter {
  constructor(definition) {
    super(definition);
  }

  /**
   * Verifies the incoming payload's google_key in constant time against the integration's configured secret.
   *
   * @param {string} payloadGoogleKey - Incoming google_key from Google webhook payload
   * @param {string} storedKey - Decrypted expected google_key from integration configuration
   * @returns {{ valid: boolean, error?: string }}
   */
  static verifyGoogleKey(payloadGoogleKey, storedKey) {
    if (!storedKey) {
      return { valid: false, error: 'Integration has no configured google_key' };
    }
    if (!payloadGoogleKey || typeof payloadGoogleKey !== 'string') {
      return { valid: false, error: 'Missing or invalid google_key in payload' };
    }

    try {
      const a = Buffer.from(payloadGoogleKey, 'utf8');
      const b = Buffer.from(storedKey, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { valid: false, error: 'Invalid google_key' };
      }
      return { valid: true };
    } catch {
      return { valid: false, error: 'Key verification failed' };
    }
  }

  /**
   * Normalizes standard Google Ads Lead Form payload.
   *
   * @param {object} payload - Incoming webhook request body
   * @param {object} [integration] - Integration record with field_mapping
   * @returns {{ fields: object, idempotencyKey: string, externalId: string, isTest: boolean, sourceDetails: object }}
   */
  static normalize(payload, integration = {}) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid Google Ads payload');
    }

    const isTest = Boolean(payload.is_test);
    const rawFields = {};

    if (Array.isArray(payload.user_column_data)) {
      for (const col of payload.user_column_data) {
        if (!col || !col.column_id) continue;
        const val = col.string_value !== undefined && col.string_value !== null ? String(col.string_value).trim() : '';
        rawFields[col.column_id] = val;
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

    let firstName = '';
    let lastName = '';

    for (const [colId, val] of Object.entries(rawFields)) {
      const mappedTarget = fieldMapping[colId] || colId;
      const upperCol = colId.toUpperCase();
      const lowerTarget = mappedTarget.toLowerCase();

      if (upperCol === 'FULL_NAME' || ['name', 'full_name'].includes(lowerTarget)) {
        normalized.name = normalized.name || val;
      } else if (upperCol === 'FIRST_NAME' || lowerTarget === 'first_name') {
        firstName = val;
      } else if (upperCol === 'LAST_NAME' || lowerTarget === 'last_name') {
        lastName = val;
      } else if (upperCol === 'EMAIL' || ['email', 'email_address'].includes(lowerTarget)) {
        normalized.email = normalized.email || val;
      } else if (upperCol === 'PHONE_NUMBER' || ['phone', 'phone_number', 'mobile'].includes(lowerTarget)) {
        normalized.phone = normalized.phone || val;
      } else if (upperCol === 'COMPANY_NAME' || ['company_name', 'company'].includes(lowerTarget)) {
        normalized.companyName = val;
        normalized.businessType = 'B2B';
      } else if (upperCol === 'POSTAL_CODE' || lowerTarget === 'postal_code') {
        normalized.customFields.postal_code = val;
      } else if (upperCol === 'CITY' || lowerTarget === 'city') {
        normalized.customFields.city = val;
      } else {
        normalized.customFields[mappedTarget] = val;
      }
    }

    if (!normalized.name && (firstName || lastName)) {
      normalized.name = [firstName, lastName].filter(Boolean).join(' ');
    }

    const leadId = payload.lead_id ? String(payload.lead_id) : (isTest ? `test_${Date.now()}` : `lead_${Date.now()}`);

    const sourceDetails = {
      provider: 'google_ads',
      lead_id: payload.lead_id || null,
      form_id: payload.form_id || null,
      campaign_id: payload.campaign_id || null,
      gclid: payload.gclid || null,
      is_test: isTest
    };

    return {
      fields: normalized,
      idempotencyKey: `gads_${leadId}`,
      externalId: leadId,
      isTest,
      sourceDetails
    };
  }
}

module.exports = GoogleAdsAdapter;
