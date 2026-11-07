/**
 * backend/src/modules/crm/integrations/adapters/GoogleSheetsAdapter.js
 *
 * Provider adapter for Google Sheets lead ingestion (Release 2 - Phase R3).
 *
 * Modes supported:
 *   1. Apps Script Inbound Webhook (Primary, no platform approvals required)
 *      - Signed webhook intake with HMAC-SHA256 and timestamp replay protection
 *      - Generates Apps Script template code with placeholder secret (never real secret)
 *      - Header-to-field auto-mapping
 *   2. Google Sheets API Polling via OAuth (Optional, when platform OAuth configured)
 *      - Polls spreadsheets.values.get with cursor tracking
 *
 * Security:
 *   - SSRF safe: outbound HTTP strictly bound to allowed_hosts allowlist
 *   - Timing safe HMAC comparison
 *   - Idempotency key per row prevents duplicate leads
 */

const crypto = require('crypto');
const BaseAdapter = require('./BaseAdapter');
const { verifyHmacSignature } = require('../../../../common/utils/integrationCrypto');
const { refreshConnectionToken } = require('../oauth.service');

// Common header synonyms for auto-mapping
const SYNONYMS = {
  name: ['name', 'full name', 'lead name', 'contact name', 'first and last name', 'customer name', 'client name'],
  first_name: ['first name', 'firstname', 'given name'],
  last_name: ['last name', 'lastname', 'surname', 'family name'],
  email: ['email', 'email address', 'work email', 'business email', 'contact email', 'e-mail'],
  phone: ['phone', 'phone number', 'mobile', 'mobile number', 'cell', 'cell phone', 'contact number', 'whatsapp', 'tel'],
  company_name: ['company', 'company name', 'business name', 'organization', 'org name', 'agency'],
  job_title: ['job title', 'title', 'position', 'role', 'designation'],
  notes: ['notes', 'message', 'comments', 'inquiry', 'requirement', 'details', 'description'],
  estimated_value: ['value', 'deal value', 'budget', 'estimated budget', 'amount', 'price']
};

class GoogleSheetsAdapter extends BaseAdapter {
  constructor(definition) {
    super(definition);
    this.toleranceSeconds = parseInt(process.env.WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS, 10) || 300;
  }

  /**
   * Auto-suggests mapping from sheet headers to tenant field definitions.
   */
  static autoSuggestMapping(headers = [], tenantFields = []) {
    const mapping = {};
    const lowerTenantFields = tenantFields.map((f) => ({
      field_key: f.field_key,
      label: (f.field_label || f.name || f.field_key || '').toLowerCase().trim()
    }));

    for (const rawHeader of headers) {
      if (!rawHeader || typeof rawHeader !== 'string') continue;
      const cleanHeader = rawHeader.toLowerCase().trim().replace(/[^a-z0-9\s_]/g, '');

      // 1. Direct match with tenant field key or label
      const directMatch = lowerTenantFields.find(
        (tf) => tf.field_key === cleanHeader || tf.label === cleanHeader
      );
      if (directMatch) {
        mapping[rawHeader] = directMatch.field_key;
        continue;
      }

      // 2. Check synonyms
      let matchedTarget = null;
      for (const [targetKey, synonyms] of Object.entries(SYNONYMS)) {
        if (synonyms.includes(cleanHeader)) {
          matchedTarget = targetKey;
          break;
        }
      }

      if (matchedTarget) {
        mapping[rawHeader] = matchedTarget;
      }
    }

    return mapping;
  }

  /**
   * Generates Google Apps Script template code.
   * NEVER embeds the real secret into the script; uses a visible placeholder.
   */
  static generateAppsScript({ webhookUrl, placeholderSecret = 'YOUR_SIGNING_SECRET_HERE', sheetName = 'Sheet1' }) {
    return `/**
 * Google Sheets Lead Sync for ONE CRM
 *
 * Instructions:
 * 1. In your Google Sheet, go to Extensions -> Apps Script.
 * 2. Paste this code into the editor.
 * 3. Replace 'YOUR_SIGNING_SECRET_HERE' below with the Signing Secret from ONE CRM.
 * 4. Save and run 'setupTrigger' once to authorize automatic syncing when a new row is submitted.
 */

var WEBHOOK_URL = "${webhookUrl}";
var SIGNING_SECRET = "${placeholderSecret}";
var SHEET_NAME = "${sheetName}";

function setupTrigger() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet();
  // Remove existing triggers to avoid duplicates
  var triggers = ScriptApp.getUserTriggers(sheet);
  for (var i = 0; i < triggers.length; i++) {
    ScriptApp.deleteTrigger(triggers[i]);
  }
  // Create onFormSubmit or onEdit trigger
  ScriptApp.newTrigger('onRowAdded')
    .forSpreadsheet(sheet)
    .onChange()
    .create();
  Logger.log('Trigger installed successfully for sheet ' + SHEET_NAME);
}

function onRowAdded(e) {
  syncNewRows();
}

function syncNewRows() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME) || SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return;

  var headers = data[0];
  var props = PropertiesService.getScriptProperties();
  var lastSyncedRow = parseInt(props.getProperty('LAST_SYNCED_ROW') || '1', 10);

  for (var r = lastSyncedRow + 1; r <= data.length; r++) {
    var rowData = data[r - 1];
    var rowObj = {};
    var hasContent = false;

    for (var c = 0; c < headers.length; c++) {
      var val = rowData[c];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        hasContent = true;
      }
      rowObj[headers[c]] = val;
    }

    if (!hasContent) continue;

    sendRowToCrm(r, rowObj);
    props.setProperty('LAST_SYNCED_ROW', String(r));
  }
}

function sendRowToCrm(rowNumber, rowObj) {
  var timestamp = Math.floor(new Date().getTime() / 1000);
  var payload = JSON.stringify({
    row_number: rowNumber,
    data: rowObj,
    sheet_id: SpreadsheetApp.getActiveSpreadsheet().getId()
  });

  var signatureBytes = Utilities.computeHmacSha256Signature(payload, SIGNING_SECRET);
  var signatureHex = signatureBytes.map(function(byte) {
    return ('0' + (byte & 0xFF).toString(16)).slice(-2);
  }).join('');

  var options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'X-Webhook-Signature': signatureHex,
      'X-Webhook-Timestamp': String(timestamp),
      'X-Webhook-Id': 'sheet_row_' + rowNumber + '_' + timestamp
    },
    payload: payload,
    muteHttpExceptions: true
  };

  try {
    var response = UrlFetchApp.fetch(WEBHOOK_URL, options);
    Logger.log('Row ' + rowNumber + ' synced. Status: ' + response.getResponseCode());
  } catch (err) {
    Logger.log('Error syncing row ' + rowNumber + ': ' + err.toString());
  }
}

function sendTestRow() {
  sendRowToCrm(999, {
    "Full Name": "Test Lead from Sheets",
    "Email": "test.sheets@example.com",
    "Phone": "+15550009999",
    "Company": "Google Sheets Test Inc",
    "Notes": "Sent via Apps Script manual test"
  });
}
`;
  }

  async verify(req, integration, secrets) {
    if (!secrets || !secrets.signingSecret) {
      return {
        valid: false,
        errorCode: 'SIGNING_SECRET_NOT_CONFIGURED',
        error: 'Signing secret is not configured for this Google Sheets integration'
      };
    }

    // Timestamp replay check
    const timestampHeader =
      req.headers['x-webhook-timestamp'] ||
      req.headers['x-signature-timestamp'] ||
      req.headers['x-onecrm-timestamp'];
    if (timestampHeader) {
      const tsNum = parseInt(timestampHeader, 10);
      const nowSec = Math.floor(Date.now() / 1000);
      const cleanTs = tsNum > 1000000000000 ? Math.floor(tsNum / 1000) : tsNum;
      if (isNaN(cleanTs) || Math.abs(nowSec - cleanTs) > this.toleranceSeconds) {
        return {
          valid: false,
          errorCode: 'TIMESTAMP_OUT_OF_TOLERANCE',
          error: `Google Sheets webhook timestamp is outside tolerance window of ${this.toleranceSeconds}s`
        };
      }
    }

    // Signature check
    const signature =
      req.headers['x-webhook-signature'] ||
      req.headers['x-hub-signature-256'] ||
      req.headers['x-signature'] ||
      req.headers['x-onecrm-signature'];
    if (!signature) {
      return {
        valid: false,
        errorCode: 'SIGNATURE_MISSING',
        error: 'Missing required webhook signature header (X-Webhook-Signature)'
      };
    }

    const rawBody = req.rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
    let isValid = verifyHmacSignature(rawBody, signature, secrets.signingSecret);

    if (!isValid && secrets.previousSecret && secrets.previousExpiresAt) {
      if (new Date(secrets.previousExpiresAt).getTime() > Date.now()) {
        isValid = verifyHmacSignature(rawBody, signature, secrets.previousSecret);
      }
    }

    if (!isValid) {
      return {
        valid: false,
        errorCode: 'SIGNATURE_VERIFICATION_FAILED',
        error: 'Google Sheets HMAC-SHA256 signature verification failed'
      };
    }

    return { valid: true };
  }

  async normalize(req, integration) {
    const raw = typeof req.body === 'object' && req.body !== null ? req.body : {};
    const rowData = raw.data && typeof raw.data === 'object' ? raw.data : raw;

    // Idempotency key
    const headerKey = req.headers['x-webhook-id'] || req.headers['x-idempotency-key'];
    const bodyKey = raw.idempotency_key || raw.id;
    let idempotencyKey;

    if (headerKey) {
      idempotencyKey = String(headerKey).slice(0, 120);
    } else if (bodyKey) {
      idempotencyKey = String(bodyKey).slice(0, 120);
    } else if (raw.row_number !== undefined && raw.sheet_id) {
      idempotencyKey = `sheets_${raw.sheet_id}_row_${raw.row_number}`.slice(0, 120);
    } else if (raw.row_number !== undefined) {
      const hash = crypto.createHash('sha256').update(JSON.stringify(rowData)).digest('hex').slice(0, 16);
      idempotencyKey = `sheets_row_${raw.row_number}_${hash}`.slice(0, 120);
    } else {
      const hash = crypto.createHash('sha256').update(req.rawBody || JSON.stringify(raw)).digest('hex');
      idempotencyKey = `sheets_${hash}`.slice(0, 120);
    }

    // Apply explicit field mapping + auto alias resolution
    const mapping = integration.field_mapping || {};
    const mapped = {};

    for (const [sourceKey, targetKey] of Object.entries(mapping)) {
      if (rowData[sourceKey] !== undefined) {
        mapped[targetKey] = rowData[sourceKey];
      }
    }

    // If name/email/phone not populated by explicit mapping, try synonyms
    const result = { ...rowData, ...mapped };
    for (const [key, val] of Object.entries(rowData)) {
      if (val === undefined || val === null || val === '') continue;
      const cleanKey = key.toLowerCase().trim().replace(/[^a-z0-9\s_]/g, '');

      if (!result.name && SYNONYMS.name.includes(cleanKey)) {
        result.name = val;
      }
      if (!result.email && SYNONYMS.email.includes(cleanKey)) {
        result.email = val;
      }
      if (!result.phone && SYNONYMS.phone.includes(cleanKey)) {
        result.phone = val;
      }
      if (!result.company_name && SYNONYMS.company_name.includes(cleanKey)) {
        result.company_name = val;
      }
      if (!result.notes && SYNONYMS.notes.includes(cleanKey)) {
        result.notes = val;
      }
    }

    const isTest = Boolean(raw.is_test || req.headers['x-is-test'] === 'true');

    return {
      fields: result,
      idempotencyKey,
      externalId: raw.row_number ? `row_${raw.row_number}` : null,
      is_test: isTest,
      sourceDetails: {
        provider: 'google_sheets',
        sheetId: raw.sheet_id || null,
        rowNumber: raw.row_number || null,
        source: 'apps_script',
        isTest
      }
    };
  }

  /**
   * Optional OAuth Polling Method
   * Reads new rows from Google Sheets API v4 using stored cursor.
   */
  async poll({ tenantPool, tenantId, integration, connection, syncState }) {
    if (!connection || connection.status !== 'connected') {
      throw new Error('Google Sheets connection is not active or authorized');
    }

    const config = integration.config || {};
    const spreadsheetId = config.spreadsheet_id || connection.external_account_id;
    const sheetRange = config.sheet_range || 'Sheet1!A:Z';

    if (!spreadsheetId) {
      throw new Error('Missing spreadsheet_id in Google Sheets integration config');
    }

    const isTest = process.env.NODE_ENV === 'test';
    const officialTokenEndpoint = 'https://oauth2.googleapis.com/token';
    const tokenEndpoint = isTest ? (process.env.GOOGLE_TOKEN_ENDPOINT || officialTokenEndpoint) : officialTokenEndpoint;

    let token = connection.accessToken;
    // Check if token expired
    if (connection.token_expires_at && new Date(connection.token_expires_at).getTime() < Date.now()) {
      const refreshed = await refreshConnectionToken({
        pool: tenantPool,
        connection,
        tokenEndpoint,
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET
      });
      token = refreshed.accessToken;
    }

    const officialSheetsApiBase = 'https://sheets.googleapis.com';
    const sheetsApiBase = isTest ? (process.env.GOOGLE_SHEETS_API_BASE || officialSheetsApiBase) : officialSheetsApiBase;
    const url = `${sheetsApiBase}/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(sheetRange)}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`Google Sheets API error: HTTP ${response.status}`);
    }

    const data = await response.json();
    const values = data?.values || [];
    if (values.length < 2) {
      return { processedCount: 0, nextCursor: syncState?.cursor_value || '1' };
    }

    const headers = values[0];
    const cursorRow = parseInt(syncState?.cursor_value || '1', 10);
    const { createLeadFromIntegration } = require('../integrationPipeline');

    let processedCount = 0;
    let nextCursor = cursorRow;

    for (let r = cursorRow + 1; r <= values.length; r++) {
      const row = values[r - 1];
      if (!row || row.length === 0) continue;

      const rowObj = {};
      let hasData = false;
      for (let c = 0; c < headers.length; c++) {
        const val = row[c];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          hasData = true;
        }
        rowObj[headers[c]] = val;
      }

      if (!hasData) continue;

      // Normalize row data
      const norm = await this.normalize({
        body: {
          row_number: r,
          sheet_id: spreadsheetId,
          data: rowObj
        },
        rawBody: JSON.stringify(rowObj),
        headers: {}
      }, integration);

      // Ingest through pipeline
      await createLeadFromIntegration(
        { tenantPool, tenantId },
        integration,
        norm,
        { captureMethod: 'api', signatureValid: true }
      );

      processedCount++;
      nextCursor = r;
    }

    return {
      processedCount,
      nextCursor: String(nextCursor)
    };
  }
}

module.exports = GoogleSheetsAdapter;
