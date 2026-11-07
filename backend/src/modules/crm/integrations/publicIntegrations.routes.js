/**
 * backend/src/modules/crm/integrations/publicIntegrations.routes.js
 *
 * Public unauthenticated endpoints for Website Forms and Webhooks.
 */

const express = require('express');
const router = express.Router();

const {
  ipRateLimiter,
  keyRateLimiter,
  resolvePublicIntegration,
  handleWebsiteFormCors
} = require('./publicIntegration.middleware');

const providerRegistry = require('./providerRegistry');
const { createLeadFromIntegration } = require('./integrationPipeline');
const integrationsRepository = require('../repositories/integrations.repository');
const providerAccountLookupRepository = require('./repositories/providerAccountLookup.repository');
const { decryptSecret } = require('../../../common/utils/integrationCrypto');
const masterDb = require('../../../infrastructure/masterDb');
const tenantConnectionManager = require('../../../infrastructure/tenant/TenantConnectionManager');
const MetaLeadAdsAdapter = require('./adapters/MetaLeadAdsAdapter');
const GoogleAdsAdapter = require('./adapters/GoogleAdsAdapter');
const ApiError = require('../../../common/errors/ApiError');

async function resolveTenantPoolById(tenantId) {
  const sql = `
    SELECT
      t.tenant_id,
      t.tenant_slug,
      t.tenant_status,
      td_db.database_name,
      td_db.database_host,
      td_db.database_port,
      td_db.database_secret_reference,
      td_db.database_status
    FROM tenants t
    LEFT JOIN tenant_databases td_db ON td_db.tenant_id = t.tenant_id
    WHERE t.tenant_id = $1
    LIMIT 1
  `;
  const { rows } = await masterDb.query(sql, [tenantId]);
  if (rows.length === 0) return null;
  const row = rows[0];
  if (row.tenant_status && row.tenant_status.toLowerCase() !== 'active') {
    return { inactive: true };
  }
  const tenantMeta = {
    tenant_id: row.tenant_id,
    tenant_slug: row.tenant_slug,
    database_name: row.database_name,
    database_host: row.database_host || process.env.TENANT_DB_HOST || 'localhost',
    database_port: row.database_port || process.env.TENANT_DB_PORT || 5432,
    database_secret_reference: row.database_secret_reference || 'TENANT_DB_DEFAULT_PASS',
    database_status: row.database_status
  };
  const pool = (tenantConnectionManager.getTenantPool || tenantConnectionManager.getPool)(row.tenant_id, tenantMeta);
  return { pool, tenant: row };
}

// Middleware to capture RAW body buffer for HMAC-SHA256 signature calculation with 256KB size limit
const rawBodyCapture = (req, res, next) => {
  const MAX_SIZE = 256 * 1024; // 256KB limit
  if (req.rawBody) {
    if (req.rawBody.length > MAX_SIZE) {
      return next(new ApiError(413, 'Payload exceeds maximum limit of 256KB', 'PAYLOAD_TOO_LARGE'));
    }
    return next();
  }
  let data = [];
  let size = 0;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_SIZE) {
      req.destroy();
      return next(new ApiError(413, 'Payload exceeds maximum limit of 256KB', 'PAYLOAD_TOO_LARGE'));
    }
    data.push(chunk);
  });
  req.on('end', () => {
    req.rawBody = Buffer.concat(data);
    if (req.headers['content-type']?.includes('application/json') && req.rawBody.length > 0) {
      try {
        req.body = JSON.parse(req.rawBody.toString('utf8'));
      } catch (err) {
        return next(ApiError.badRequest('Malformed JSON body', 'MALFORMED_JSON'));
      }
    }
    next();
  });
  req.on('error', (err) => next(err));
};

// ── 1. Website Form Endpoint ──────────────────────────────────────────────────
const formRoutePaths = ['/forms/:publicKey', '/website/:publicKey', '/website-form/:publicKey'];

router.options(
  formRoutePaths,
  resolvePublicIntegration,
  handleWebsiteFormCors
);

router.post(
  formRoutePaths,
  keyRateLimiter,
  ipRateLimiter,
  resolvePublicIntegration,
  handleWebsiteFormCors,
  express.json({ limit: '256kb' }),
  express.urlencoded({ extended: true, limit: '256kb' }),
  async (req, res, next) => {
    try {
      const adapter = await providerRegistry.getAdapter('website_form');
      if (!adapter) {
        throw ApiError.internal('Website form adapter not available', 'ADAPTER_UNAVAILABLE');
      }

      // Verify origin and honeypot
      const check = await adapter.verify(req, req.integration);
      if (!check.valid) {
        // Record rejected event
        await integrationsRepository.recordIntegrationEvent(req.tenantAuth.tenantPool, {
          integration_id: req.integration.integration_id,
          idempotency_key: `wf_rej_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          status: 'rejected',
          error_code: check.errorCode || 'VERIFICATION_FAILED',
          error_message: check.error,
          payload_redacted: { formKeys: Object.keys(req.body || {}) },
          signature_valid: false,
          source_ip: req.ip
        });
        throw ApiError.forbidden(check.error, check.errorCode || 'INVALID_ORIGIN');
      }

      // Normalize fields
      const normalized = await adapter.normalize(req, req.integration);

      // Execute lead creation pipeline
      const outcome = await createLeadFromIntegration(req.tenantAuth, req.integration, normalized, {
        clientIp: req.ip,
        captureMethod: 'lead_form',
        signatureValid: true
      });

      // Return lead_id (original lead_id on duplicate) and receipt status
      return res.status(200).json({
        success: true,
        lead_id: outcome.leadId,
        status: outcome.status || (outcome.duplicate ? 'ignored_duplicate' : 'processed'),
        message: 'Thank you. Your submission has been received.',
        duplicate: Boolean(outcome.duplicate)
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── 2. Signed Inbound Webhook & Sheets Endpoints ──────────────────────────────
const webhookRoutePaths = [
  '/webhooks/:publicKey',
  '/webhook/:publicKey',
  '/sheets/:publicKey',
  '/google-sheets/:publicKey'
];

router.options(
  webhookRoutePaths,
  resolvePublicIntegration,
  (req, res) => res.status(204).end()
);

router.post(
  webhookRoutePaths,
  keyRateLimiter,
  ipRateLimiter,
  resolvePublicIntegration,
  rawBodyCapture,
  async (req, res, next) => {
    try {
      const providerCode = req.integration.provider_code || req.providerCode || 'webhook';
      const adapter = await providerRegistry.getAdapter(providerCode);
      if (!adapter) {
        throw ApiError.internal(`Adapter for ${providerCode} not available`, 'ADAPTER_UNAVAILABLE');
      }

      // Decrypt signing secrets
      const secretRecord = await integrationsRepository.getIntegrationSecrets(
        req.tenantAuth.tenantPool,
        req.integration.integration_id,
        'signing_secret'
      );

      let signingSecret = null;
      let previousSecret = null;
      if (secretRecord) {
        signingSecret = decryptSecret({
          ciphertext: secretRecord.ciphertext,
          iv: secretRecord.iv,
          tag: secretRecord.tag
        });
        if (secretRecord.previous_ciphertext && secretRecord.previous_iv && secretRecord.previous_tag) {
          previousSecret = decryptSecret({
            ciphertext: secretRecord.previous_ciphertext,
            iv: secretRecord.previous_iv,
            tag: secretRecord.previous_tag
          });
        }
      }

      const secrets = {
        signingSecret,
        previousSecret,
        previousExpiresAt: secretRecord?.previous_expires_at
      };

      // Verify HMAC-SHA256 signature and timestamp tolerance
      const check = await adapter.verify(req, req.integration, secrets);
      if (!check.valid) {
        // Record rejected event
        await integrationsRepository.recordIntegrationEvent(req.tenantAuth.tenantPool, {
          integration_id: req.integration.integration_id,
          idempotency_key: `wh_rej_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          status: 'rejected',
          error_code: check.errorCode || 'SIGNATURE_INVALID',
          error_message: check.error,
          payload_redacted: { headerKeys: Object.keys(req.headers || {}) },
          signature_valid: false,
          source_ip: req.ip
        });

        await integrationsRepository.updateIntegrationStatusAndError(
          req.tenantAuth.tenantPool,
          req.integration.integration_id,
          'error',
          check.error
        );

        return res.status(401).json({
          success: false,
          error: {
            code: check.errorCode,
            message: check.error
          }
        });
      }

      // Normalize webhook fields
      const normalized = await adapter.normalize(req, req.integration);

      // Execute lead creation pipeline
      const outcome = await createLeadFromIntegration(req.tenantAuth, req.integration, normalized, {
        clientIp: req.ip,
        captureMethod: 'webhook',
        signatureValid: true
      });

      return res.status(200).json({
        success: true,
        lead_id: outcome.leadId,
        status: outcome.status,
        duplicate: Boolean(outcome.duplicate)
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── 3. Meta Lead Ads Webhook Handshake & Ingestion ────────────────────────────
router.get('/meta/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const verifyToken = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const check = MetaLeadAdsAdapter.verifyWebhookChallenge(mode, verifyToken, challenge);
  if (!check.valid) {
    return res.status(403).send(check.error || 'Verification failed');
  }
  return res.status(200).send(check.challenge);
});

router.post(
  '/meta/webhook',
  ipRateLimiter,
  rawBodyCapture,
  async (req, res, next) => {
    try {
      const adapter = await providerRegistry.getAdapter('meta_lead_ads');
      const sigHeader = req.headers['x-hub-signature-256'];
      const sigCheck = MetaLeadAdsAdapter.verifySignature(req.rawBody, sigHeader);
      if (!sigCheck.valid) {
        return res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_SIGNATURE',
            message: sigCheck.error || 'HMAC signature verification failed'
          }
        });
      }

      const payload = req.body || {};
      const entries = Array.isArray(payload.entry) ? payload.entry : [];
      if (entries.length === 0) {
        return res.status(200).json({ success: true, processed: 0 });
      }

      let totalCreated = 0;
      for (const entry of entries) {
        const pageId = String(entry.id || '');
        if (!pageId) continue;

        // Server-side tenant resolution from external account (page_id)
        const lookup = await providerAccountLookupRepository.lookupAccount('meta_lead_ads', pageId);
        if (!lookup) {
          // Acknowledge safely without writes or leaking tenant existence (R2.6)
          continue;
        }

        const resolved = await resolveTenantPoolById(lookup.tenant_id);
        if (!resolved || resolved.inactive || !resolved.pool) continue;

        const isEnabled = await providerRegistry.isProviderEnabled('meta_lead_ads', lookup.tenant_id);
        if (!isEnabled) continue;

        const integration = await integrationsRepository.getIntegrationById(
          { tenantPool: resolved.pool },
          lookup.integration_id
        );
        if (!integration || integration.is_active === false) continue;

        // Decrypt Page Access Token
        const conn = (await integrationsRepository.getConnectionDecrypted(
          resolved.pool,
          lookup.integration_id,
          pageId
        )) || (await integrationsRepository.getConnectionDecrypted(
          resolved.pool,
          lookup.integration_id
        ));
        const pageAccessToken = conn?.accessToken || integration.config?.page_access_token;
        if (!pageAccessToken) {
          await integrationsRepository.updateIntegrationStatusAndError(
            resolved.pool,
            integration.integration_id,
            'error',
            'Missing Meta Page Access Token'
          );
          continue;
        }

        const changes = Array.isArray(entry.changes) ? entry.changes : [];
        for (const change of changes) {
          if (change.field !== 'leadgen') continue;
          const changeVal = change.value || {};
          const leadgenId = String(changeVal.leadgen_id || '');
          if (!leadgenId) continue;

          let rawLead;
          try {
            const fetchImpl = global.__META_MOCK_FETCH__ || global.fetch;
            rawLead = await adapter.fetchLeadData(leadgenId, pageAccessToken, fetchImpl);
          } catch (err) {
            const errMsg = err.message || '';
            if (errMsg.includes('190')) {
              await integrationsRepository.updateIntegrationStatusAndError(
                resolved.pool,
                integration.integration_id,
                'error',
                'Meta page access token expired or invalid (Error 190). Please reconnect.'
              );
            }
            await integrationsRepository.recordIntegrationEvent(resolved.pool, {
              integration_id: integration.integration_id,
              idempotency_key: `meta_err_${leadgenId}_${Date.now()}`,
              status: 'error',
              error_code: 'GRAPH_API_ERROR',
              error_message: errMsg,
              payload_redacted: { leadgenId, pageId },
              signature_valid: true,
              source_ip: req.ip
            });
            continue;
          }

          const normalized = MetaLeadAdsAdapter.normalizeLead(rawLead, integration, {
            page_id: pageId,
            form_id: changeVal.form_id,
            ad_id: changeVal.ad_id,
            adgroup_id: changeVal.adgroup_id
          });

          await createLeadFromIntegration(
            { tenantPool: resolved.pool, tenantId: lookup.tenant_id },
            integration,
            normalized,
            {
              clientIp: req.ip,
              captureMethod: 'meta_lead_ads',
              signatureValid: true
            }
          );
          totalCreated++;
        }
      }

      return res.status(200).json({ success: true, processed: true, count: totalCreated });
    } catch (err) {
      next(err);
    }
  }
);

// ── 4. Google Ads Lead Form Webhook Ingestion ──────────────────────────────────
const googleAdsPaths = ['/google-ads/:publicKey', '/googleads/:publicKey'];

router.options(googleAdsPaths, resolvePublicIntegration, (req, res) => res.status(204).end());

router.post(
  googleAdsPaths,
  keyRateLimiter,
  ipRateLimiter,
  resolvePublicIntegration,
  express.json({ limit: '256kb' }),
  async (req, res, next) => {
    try {
      const adapter = await providerRegistry.getAdapter('google_ads');
      if (!adapter) {
        throw ApiError.internal('Google Ads adapter not available', 'ADAPTER_UNAVAILABLE');
      }

      // Retrieve and decrypt configured google_key
      let storedKey = req.integration.config?.google_key;
      if (!storedKey) {
        const secretRecord = (await integrationsRepository.getIntegrationSecrets(
          req.tenantAuth.tenantPool,
          req.integration.integration_id,
          'google_key'
        )) || (await integrationsRepository.getIntegrationSecrets(
          req.tenantAuth.tenantPool,
          req.integration.integration_id,
          'signing_secret'
        ));

        if (secretRecord) {
          storedKey = decryptSecret({
            ciphertext: secretRecord.ciphertext,
            iv: secretRecord.iv,
            tag: secretRecord.tag
          });
        }
      }

      const incomingKey = req.body?.google_key;
      const keyCheck = GoogleAdsAdapter.verifyGoogleKey(incomingKey, storedKey);
      if (!keyCheck.valid) {
        await integrationsRepository.recordIntegrationEvent(req.tenantAuth.tenantPool, {
          integration_id: req.integration.integration_id,
          idempotency_key: `gads_rej_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          status: 'rejected',
          error_code: 'INVALID_GOOGLE_KEY',
          error_message: keyCheck.error || 'Google key verification failed',
          payload_redacted: { lead_id: req.body?.lead_id },
          signature_valid: false,
          source_ip: req.ip
        });

        await integrationsRepository.updateIntegrationStatusAndError(
          req.tenantAuth.tenantPool,
          req.integration.integration_id,
          'error',
          keyCheck.error
        );

        return res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_GOOGLE_KEY',
            message: keyCheck.error
          }
        });
      }

      // Normalize Google Ads lead
      const normalized = GoogleAdsAdapter.normalize(req.body, req.integration);

      const outcome = await createLeadFromIntegration(
        req.tenantAuth,
        req.integration,
        normalized,
        {
          clientIp: req.ip,
          captureMethod: 'google_ads',
          isTest: normalized.isTest,
          signatureValid: true
        }
      );

      return res.status(200).json({
        success: true,
        lead_id: outcome.leadId,
        status: outcome.status,
        duplicate: Boolean(outcome.duplicate)
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
