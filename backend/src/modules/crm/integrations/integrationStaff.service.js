/**
 * backend/src/modules/crm/integrations/integrationStaff.service.js
 *
 * Staff service for Client Admin managing integrations, secrets, snippets, and events.
 */

const ApiError = require('../../../common/errors/ApiError');
const integrationsRepository = require('../repositories/integrations.repository');
const providerAccountLookupRepository = require('./repositories/providerAccountLookup.repository');
const providerRegistry = require('./providerRegistry');
const { retryFailedEvent } = require('./integrationPipeline');
const {
  encryptSecret,
  decryptSecret,
  generatePublicKey,
  generateSecret
} = require('../../../common/utils/integrationCrypto');
const { audit } = require('../../../common/services/audit.service');

function computeEffectiveStatus(integration) {
  if (integration.is_active === false) return 'not_configured';
  if (integration.last_error) return 'error';
  if (integration.status === 'active' && integration.last_event_at) return 'active';
  if (integration.status === 'verified' || integration.status === 'verified_untested') return 'verified';
  if (integration.status === 'configured_untested') return 'configured_untested';
  if (integration.public_key) return 'configured_untested';
  return 'not_configured';
}

async function assertIntegrationsSchema(pool) {
  const hasSchema = await integrationsRepository.checkIntegrationsSchema(pool);
  if (!hasSchema) {
    throw ApiError.conflict('Tenant schema upgrade required for lead integrations', 'TENANT_SCHEMA_UPGRADE_REQUIRED');
  }
}

async function listIntegrations(auth) {
  await assertIntegrationsSchema(auth.tenantPool);
  const rows = await integrationsRepository.listIntegrations(auth);
  return rows.map((row) => ({
    ...row,
    status: computeEffectiveStatus(row)
  }));
}

async function getIntegrationById(auth, id) {
  await assertIntegrationsSchema(auth.tenantPool);
  const integration = await integrationsRepository.getIntegrationById(auth, id);
  if (!integration) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }
  return {
    ...integration,
    status: computeEffectiveStatus(integration)
  };
}

async function createIntegration(auth, data) {
  await assertIntegrationsSchema(auth.tenantPool);
  const providerCode = data.provider_code || data.providerCode;
  if (!providerCode) {
    throw ApiError.badRequest('provider_code is required', 'PROVIDER_CODE_REQUIRED');
  }

  // Verify provider exists and is enabled for this tenant
  const isEnabled = await providerRegistry.isProviderEnabled(providerCode, auth.tenantId);
  if (!isEnabled) {
    throw ApiError.forbidden(`Provider '${providerCode}' is disabled by platform administration`, 'PROVIDER_DISABLED');
  }

  const def = await providerRegistry.getProviderDefinition(providerCode);
  if (!def || def.release > 2) {
    throw ApiError.badRequest(`Provider '${providerCode}' is not available in Release 2`, 'PROVIDER_NOT_AVAILABLE');
  }

  // Generate keys
  const publicKey = generatePublicKey(`pk_${providerCode.slice(0, 4)}_`);
  const rawSecret = generateSecret(`sec_${providerCode.slice(0, 4)}_`);

  // Encrypt secret for storage
  const encrypted = encryptSecret(rawSecret);

  const normalizedData = {
    ...data,
    provider_code: providerCode,
    allowed_domains: data.allowed_domains || data.allowedDomains || [],
    assignment_mode: data.assignment_mode || data.assignmentMode || 'unassigned',
    assignment_config: data.assignment_config || data.assignmentConfig || {},
    field_mapping: data.field_mapping || data.fieldMapping || {},
    config: data.config || data.configuration || {},
    lead_source_id: data.lead_source_id || data.leadSourceId || null,
    public_key: publicKey,
    status: 'configured_untested'
  };

  const integration = await integrationsRepository.createIntegration(auth, normalizedData);

  // Save encrypted secret
  await integrationsRepository.saveIntegrationSecret(auth.tenantPool, integration.integration_id, encrypted);

  // If page_id and page_access_token are provided (e.g. Meta Lead Ads), save connection and register lookup
  const pageId = data.page_id || data.pageId || data.config?.page_id;
  const pageToken = data.page_access_token || data.pageAccessToken || data.config?.page_access_token;
  if (pageId && pageToken) {
    await integrationsRepository.saveConnection(auth.tenantPool, {
      integration_id: integration.integration_id,
      external_account_id: String(pageId),
      external_account_name: data.page_name || data.pageName || null,
      scopes: ['leads_retrieval', 'pages_manage_metadata', 'pages_show_list'],
      accessToken: String(pageToken),
      metadata: { page_id: pageId }
    });

    await providerAccountLookupRepository.registerAccount({
      providerCode,
      externalAccountId: String(pageId),
      tenantId: auth.tenantId,
      integrationId: integration.integration_id,
      metadata: { page_id: pageId }
    });
  }

  await audit(auth, 'create', 'integrations', 'integration', integration.integration_id, {
    providerCode,
    name: integration.name
  });

  // Return raw secret ONCE at creation (for Google Ads, exposed as googleKey)
  return {
    ...integration,
    status: 'configured_untested',
    publicKey: integration.public_key,
    signingSecret: rawSecret, // shown once
    googleKey: providerCode === 'google_ads' ? rawSecret : undefined,
    maskedTail: encrypted.maskedTail
  };
}

async function updateIntegration(auth, id, data) {
  await assertIntegrationsSchema(auth.tenantPool);
  const existing = await integrationsRepository.getIntegrationById(auth, id);
  if (!existing) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  // If page_id and page_access_token are updated (e.g. Meta Lead Ads)
  const pageId = data.page_id || data.pageId || data.config?.page_id;
  const pageToken = data.page_access_token || data.pageAccessToken || data.config?.page_access_token;
  if (pageId && pageToken) {
    await integrationsRepository.saveConnection(auth.tenantPool, {
      integration_id: id,
      external_account_id: String(pageId),
      external_account_name: data.page_name || data.pageName || null,
      scopes: ['leads_retrieval', 'pages_manage_metadata', 'pages_show_list'],
      accessToken: String(pageToken),
      metadata: { page_id: pageId }
    });

    await providerAccountLookupRepository.registerAccount({
      providerCode: existing.provider_code,
      externalAccountId: String(pageId),
      tenantId: auth.tenantId,
      integrationId: id,
      metadata: { page_id: pageId }
    });
  }

  const updated = await integrationsRepository.updateIntegration(auth, id, data);
  await audit(auth, 'update', 'integrations', 'integration', id, { updatedFields: Object.keys(data) });

  return {
    ...updated,
    status: computeEffectiveStatus(updated)
  };
}

async function deleteIntegration(auth, id) {
  await assertIntegrationsSchema(auth.tenantPool);
  const existing = await integrationsRepository.getIntegrationById(auth, id);
  if (!existing) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  await integrationsRepository.deleteIntegration(auth, id);
  await providerAccountLookupRepository.unregisterByIntegration(auth.tenantId, id).catch(() => {});
  await audit(auth, 'delete', 'integrations', 'integration', id);

  return { deleted: true, id };
}

async function connectExternalAccount(auth, id, { externalAccountId, externalAccountName, accessToken, scopes = [], metadata = {} }) {
  await assertIntegrationsSchema(auth.tenantPool);
  const integration = await integrationsRepository.getIntegrationById(auth, id);
  if (!integration) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  const connection = await integrationsRepository.saveConnection(auth.tenantPool, {
    integration_id: id,
    external_account_id: String(externalAccountId),
    external_account_name: externalAccountName || null,
    scopes,
    accessToken: String(accessToken),
    metadata
  });

  await providerAccountLookupRepository.registerAccount({
    providerCode: integration.provider_code,
    externalAccountId: String(externalAccountId),
    tenantId: auth.tenantId,
    integrationId: id,
    metadata
  });

  await integrationsRepository.updateIntegrationStatusAndError(auth.tenantPool, id, 'configured_untested', null);

  await audit(auth, 'connect_account', 'integrations', 'integration', id, {
    externalAccountId,
    providerCode: integration.provider_code
  });

  return {
    success: true,
    connectionId: connection.connection_id,
    externalAccountId,
    status: 'configured_untested'
  };
}

async function rotateSecret(auth, id, gracePeriodMinutes = 10) {
  await assertIntegrationsSchema(auth.tenantPool);
  const existing = await integrationsRepository.getIntegrationById(auth, id);
  if (!existing) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  const newRawSecret = generateSecret(`sec_${existing.provider_code.slice(0, 4)}_`);
  const encrypted = encryptSecret(newRawSecret);

  const secretRecord = await integrationsRepository.rotateIntegrationSecret(
    auth.tenantPool,
    id,
    encrypted,
    gracePeriodMinutes
  );

  await audit(auth, 'rotate_secret', 'integrations', 'integration', id, {
    gracePeriodMinutes
  });

  return {
    integrationId: id,
    signingSecret: newRawSecret, // shown once
    maskedTail: encrypted.maskedTail,
    rotatedAt: secretRecord.rotated_at,
    graceExpiresAt: secretRecord.previous_expires_at
  };
}

async function revokeKey(auth, id) {
  await assertIntegrationsSchema(auth.tenantPool);
  const existing = await integrationsRepository.getIntegrationById(auth, id);
  if (!existing) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  await integrationsRepository.revokeIntegrationKey(auth.tenantPool, id);
  await audit(auth, 'revoke_key', 'integrations', 'integration', id);

  return { revoked: true, id };
}

async function regenerateKey(auth, id) {
  await assertIntegrationsSchema(auth.tenantPool);
  const existing = await integrationsRepository.getIntegrationById(auth, id);
  if (!existing) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  const newPublicKey = generatePublicKey(`pk_${existing.provider_code.slice(0, 4)}_`);
  const updated = await integrationsRepository.regenerateIntegrationKey(
    auth.tenantPool,
    id,
    newPublicKey,
    auth.tenantId
  );

  await audit(auth, 'regenerate_key', 'integrations', 'integration', id, {
    newPublicKey
  });

  return {
    integrationId: id,
    publicKey: newPublicKey,
    status: 'configured_untested'
  };
}

async function sendTestEvent(auth, id) {
  await assertIntegrationsSchema(auth.tenantPool);
  const integration = await integrationsRepository.getIntegrationById(auth, id);
  if (!integration) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  // Test ping sets configured_untested, never active
  const updatedStatus = integration.last_event_at ? integration.status : 'configured_untested';
  await integrationsRepository.updateIntegrationStatusAndError(auth.tenantPool, id, updatedStatus, null);

  await audit(auth, 'test_ping', 'integrations', 'integration', id);

  return {
    success: true,
    status: updatedStatus,
    message: 'Test ping acknowledged. Integration configured correctly but remains untested by live events.'
  };
}

async function getSnippet(auth, id) {
  await assertIntegrationsSchema(auth.tenantPool);
  const integration = await integrationsRepository.getIntegrationById(auth, id);
  if (!integration) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  const baseUrl = (process.env.PUBLIC_API_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
  const pk = integration.public_key;

  if (integration.provider_code === 'website_form') {
    const htmlSnippet = `<!-- One CRM Website Lead Form -->
<form action="${baseUrl}/api/v1/public/integrations/website/${pk}" method="POST" id="one-crm-lead-form">
  <!-- Bot Honeypot (leave hidden & empty) -->
  <input type="text" name="_hp" style="display:none !important;" tabindex="-1" autocomplete="off" />

  <div>
    <label for="name">Full Name *</label>
    <input type="text" id="name" name="name" required placeholder="John Doe" />
  </div>

  <div>
    <label for="email">Email Address</label>
    <input type="email" id="email" name="email" placeholder="john@example.com" />
  </div>

  <div>
    <label for="phone">Phone Number</label>
    <input type="tel" id="phone" name="phone" placeholder="+1 555-0100" />
  </div>

  <button type="submit">Submit Inquiry</button>
</form>
<script>
  document.getElementById('one-crm-lead-form').addEventListener('submit', async function(e) {
    e.preventDefault();
    const form = e.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const result = await res.json();
      if (res.ok) {
        alert(result.message || 'Thank you! Your inquiry has been received.');
        form.reset();
      } else {
        alert('Error: ' + (result.error?.message || 'Submission failed'));
      }
    } catch (err) {
      alert('Network error submitting inquiry.');
    }
  });
</script>`;

    return {
      providerCode: 'website_form',
      endpointUrl: `${baseUrl}/api/v1/public/integrations/website/${pk}`,
      publicKey: pk,
      snippet: htmlSnippet
    };
  }

  if (integration.provider_code === 'webhook') {
    const curlSnippet = `# Inbound Signed Webhook Request Example
# Replace YOUR_SIGNING_SECRET with your integration secret to compute HMAC-SHA256 signature
TIMESTAMP=$(date +%s)
PAYLOAD='{"name":"Jane Smith","email":"jane@example.com","phone":"+15550199","company_name":"Acme","customFields":{"budget":50000}}'
SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "YOUR_SIGNING_SECRET" | sed 's/^.* //')

curl -X POST "${baseUrl}/api/v1/public/integrations/webhook/${pk}" \\
  -H "Content-Type: application/json" \\
  -H "X-Webhook-Signature: $SIGNATURE" \\
  -H "X-Webhook-Timestamp: $TIMESTAMP" \\
  -H "X-Idempotency-Key: evt_$(date +%s%N)" \\
  -d "$PAYLOAD"`;

    return {
      providerCode: 'webhook',
      endpointUrl: `${baseUrl}/api/v1/public/integrations/webhook/${pk}`,
      publicKey: pk,
      snippet: curlSnippet
    };
  }

  if (integration.provider_code === 'google_sheets') {
    const GoogleSheetsAdapter = require('./adapters/GoogleSheetsAdapter');
    const webhookUrl = `${baseUrl}/api/v1/public/integrations/sheets/${pk}`;
    const appsScript = GoogleSheetsAdapter.generateAppsScript({
      webhookUrl,
      placeholderSecret: 'YOUR_SIGNING_SECRET_HERE'
    });

    return {
      providerCode: 'google_sheets',
      endpointUrl: webhookUrl,
      publicKey: pk,
      snippet: appsScript
    };
  }

  if (integration.provider_code === 'meta_lead_ads') {
    const webhookUrl = `${baseUrl}/api/v1/public/integrations/meta/webhook`;
    const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN || 'meta_default_verify_token';
    const instructions = `# Meta Lead Ads Webhook Setup Instructions
# 1. In your Meta App Dashboard, navigate to Webhooks -> Page
# 2. Configure Callback URL:
${webhookUrl}
# 3. Configure Verify Token:
${verifyToken}
# 4. Subscribe to the 'leadgen' field
# 5. In Lead Access Manager, assign CRM access to your Page`;

    return {
      providerCode: 'meta_lead_ads',
      endpointUrl: webhookUrl,
      publicKey: pk,
      verifyToken,
      snippet: instructions
    };
  }

  if (integration.provider_code === 'google_ads') {
    const webhookUrl = `${baseUrl}/api/v1/public/integrations/google-ads/${pk}`;
    const curlExample = `# Google Ads Lead Form Webhook Configuration
# In Google Ads, configure your lead form extension with:
# Webhook URL:
${webhookUrl}
# Key: Use the Google Key generated for this integration

# Test submission example (is_test: true advances status without creating leads):
curl -X POST "${webhookUrl}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "lead_id": "test_lead_123",
    "google_key": "YOUR_GOOGLE_KEY",
    "is_test": true,
    "user_column_data": [
      { "column_id": "FULL_NAME", "string_value": "Alex Rivera" },
      { "column_id": "EMAIL", "string_value": "alex@example.com" },
      { "column_id": "PHONE_NUMBER", "string_value": "+15550188" }
    ]
  }'`;

    return {
      providerCode: 'google_ads',
      endpointUrl: webhookUrl,
      publicKey: pk,
      snippet: curlExample
    };
  }

  return {
    providerCode: integration.provider_code,
    endpointUrl: `${baseUrl}/api/v1/public/integrations/${integration.provider_code}/${pk}`,
    publicKey: pk,
    snippet: ''
  };
}

async function listEvents(auth, id, query) {
  await assertIntegrationsSchema(auth.tenantPool);
  const integration = await integrationsRepository.getIntegrationById(auth, id);
  if (!integration) {
    throw ApiError.notFound('Integration not found', 'INTEGRATION_NOT_FOUND');
  }

  const limit = parseInt(query?.limit, 10) || 50;
  const offset = parseInt(query?.offset, 10) || 0;
  const status = query?.status || null;

  return integrationsRepository.listIntegrationEvents(auth, id, { limit, offset, status });
}

async function retryEvent(auth, eventId) {
  await assertIntegrationsSchema(auth.tenantPool);
  return retryFailedEvent(auth, eventId);
}

module.exports = {
  listIntegrations,
  getIntegrationById,
  createIntegration,
  updateIntegration,
  deleteIntegration,
  connectExternalAccount,
  rotateSecret,
  revokeKey,
  regenerateKey,
  sendTestEvent,
  getSnippet,
  listEvents,
  retryEvent
};
