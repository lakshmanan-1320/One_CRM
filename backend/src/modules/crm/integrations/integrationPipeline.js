/**
 * backend/src/modules/crm/integrations/integrationPipeline.js
 *
 * Core execution pipeline for creating leads from integrations.
 * Enforces:
 *   - Schema verification
 *   - Idempotency BEFORE lead creation (repeated event does NOT advance Round Robin)
 *   - Server-side validation (name, email-or-phone, dynamic custom fields)
 *   - Duplicate detection without auto-merging
 *   - Dynamic source attribution (from integration.lead_source_id)
 *   - Assignment mode (unassigned, specific_user, round_robin)
 *   - Event logging with redacted payload & sanitized errors
 *   - Status transition: verified real event sets status = 'active'
 */

const ApiError = require('../../../common/errors/ApiError');
const crmRepository = require('../repositories');
const integrationsRepository = require('../repositories/integrations.repository');
const { validateCustomFields } = require('../crm.service');

function redactPayload(payload) {
  if (!payload || typeof payload !== 'object') return {};
  const sensitiveKeys = ['password', 'secret', 'token', 'authorization', 'api_key', 'apikey', 'credit_card', 'cvv'];
  const copy = JSON.parse(JSON.stringify(payload));

  function scrub(obj) {
    if (!obj || typeof obj !== 'object') return;
    for (const k of Object.keys(obj)) {
      if (sensitiveKeys.some((s) => k.toLowerCase().includes(s))) {
        obj[k] = '[REDACTED]';
      } else if (typeof obj[k] === 'object') {
        scrub(obj[k]);
      }
    }
  }

  scrub(copy);
  return copy;
}

async function createLeadFromIntegration(tenantAuth, integration, normalized, options = {}) {
  const pool = tenantAuth.tenantPool;
  const hasSchema = await integrationsRepository.checkIntegrationsSchema(pool);
  if (!hasSchema) {
    throw ApiError.badRequest(
      'Tenant database requires an upgrade to support lead integrations.',
      'TENANT_SCHEMA_UPGRADE_REQUIRED'
    );
  }

  const rawFields = normalized.fields || normalized;
  const fields = { ...rawFields };
  const mapping = integration.field_mapping || {};
  for (const [sourceKey, targetKey] of Object.entries(mapping)) {
    if (fields[sourceKey] !== undefined && fields[targetKey] === undefined) {
      fields[targetKey] = fields[sourceKey];
    }
  }
  const idempotencyKey = normalized.idempotencyKey || normalized.externalId || fields.externalId || `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const externalId = normalized.externalId || fields.externalId || idempotencyKey;
  const sourceDetails = normalized.sourceDetails || {};
  const clientIp = options.clientIp || null;

  // 1. Idempotency check BEFORE creating anything
  const existingEvent = await integrationsRepository.getIntegrationEvent(
    pool,
    integration.integration_id,
    idempotencyKey
  );

  const isTest = Boolean(
    options.isTest ||
    options.is_test ||
    normalized.is_test ||
    normalized.isTest ||
    fields.is_test ||
    rawFields.is_test
  );

  // If this is a test row / ping: verify and advance status to 'verified' without creating a lead
  if (isTest) {
    await integrationsRepository.recordIntegrationEvent(pool, {
      integration_id: integration.integration_id,
      idempotency_key: idempotencyKey,
      status: 'test_verified',
      payload_redacted: redactPayload(fields),
      lead_id: null,
      signature_valid: options.signatureValid !== undefined ? options.signatureValid : true,
      source_ip: clientIp
    });

    await integrationsRepository.updateIntegrationStatusAndError(
      pool,
      integration.integration_id,
      'verified',
      null
    );

    return {
      success: true,
      leadId: null,
      status: 'test_verified',
      isTest: true,
      duplicate: false
    };
  }

  if (existingEvent) {
    if (existingEvent.status === 'processed' || existingEvent.status === 'ignored_duplicate') {
      if (existingEvent.lead_id && await crmRepository.check053Schema(pool)) {
        const leadState = await pool.query(
          'SELECT deleted_at FROM leads WHERE lead_id = $1',
          [existingEvent.lead_id]
        );
        if (leadState.rows[0]?.deleted_at) {
          await pool.query(
            `INSERT INTO activities(owner_user_id, entity_type, entity_id, activity_type, subject, description, metadata)
             SELECT $1, 'lead', $2, 'system_event', 'Integration skipped: lead in recycle bin',
                    'Skipped, lead in recycle bin', $3::jsonb
             WHERE NOT EXISTS (
               SELECT 1 FROM activities
               WHERE entity_type = 'lead' AND entity_id = $2
                 AND metadata->>'idempotencyKey' = $4
             )`,
            [tenantAuth.userId || null, existingEvent.lead_id,
              JSON.stringify({ integrationId: integration.integration_id, idempotencyKey }), idempotencyKey]
          );
          return {
            duplicate: true,
            leadId: existingEvent.lead_id,
            status: 'ignored_duplicate',
            skippedReason: 'lead_in_recycle_bin',
            message: 'Integration event already processed; skipped, lead in recycle bin'
          };
        }
      }
      return {
        duplicate: true,
        leadId: existingEvent.lead_id,
        status: 'ignored_duplicate',
        message: 'Integration event already processed'
      };
    }
    if (existingEvent.status === 'rejected' && !options.isRetry) {
      return {
        duplicate: true,
        status: 'rejected',
        message: 'Integration event was previously rejected'
      };
    }
  }

  // 2. Validate against tenant's active lead form schema
  const { validateCustomFields } = require('../crm.service');
  try {
    // Form-level active check (only for lead_form capture method)
    const captureMethod = options.captureMethod || (integration.provider_code === 'website_form' ? 'lead_form' : 'webhook');
    if (captureMethod === 'lead_form') {
      const formSettings = await crmRepository.getFormSettings(tenantAuth);
      if (formSettings.active === false) {
        throw ApiError.badRequest('Lead form is currently deactivated for this tenant', 'LEAD_FORM_INACTIVE');
      }
    }

    await validateCustomFields(tenantAuth, fields, false);
  } catch (valErr) {
    // Record rejected event
    await integrationsRepository.recordIntegrationEvent(pool, {
      integration_id: integration.integration_id,
      idempotency_key: idempotencyKey,
      status: 'rejected',
      error_code: valErr.code || 'VALIDATION_FAILED',
      error_message: valErr.message,
      payload_redacted: redactPayload(fields),
      lead_id: null,
      signature_valid: options.signatureValid !== undefined ? options.signatureValid : true,
      source_ip: clientIp
    });

    await integrationsRepository.updateIntegrationStatusAndError(
      pool,
      integration.integration_id,
      'error',
      valErr.message
    );
    throw valErr;
  }

  // 3. Duplicate detection by email & phone (flags duplicateWarning, never auto-merges)
  const dupCheck = await crmRepository.checkDuplicateLeads(tenantAuth, {
    email: fields.email,
    phone: fields.phone
  });

  // 4. Source attribution from integration.lead_source_id
  let sourceId = integration.lead_source_id || null;
  let sourceName = 'Integration';
  if (sourceId) {
    try {
      const { rows: srcRows } = await pool.query(
        'SELECT name FROM lead_sources WHERE lead_source_id = $1',
        [sourceId]
      );
      if (srcRows.length > 0) sourceName = srcRows[0].name;
    } catch {
      // fallback
    }
  }

  // 5. Assignment Mode Determination
  let ownerUserId = null;
  let unassignedReason = null;
  let pendingRoundRobin = false;

  if (integration.assignment_mode === 'specific_user') {
    ownerUserId = integration.assignment_config?.userId || null;
  } else if (integration.assignment_mode === 'round_robin') {
    const eligible = await crmRepository.getEligibleAssignees(tenantAuth);
    if (!eligible || eligible.length === 0) {
      unassignedReason = 'No eligible assignees found for Round Robin distribution';
    } else {
      pendingRoundRobin = true;
    }
  }

  // 6. Lead insertion
  const enrichedSourceDetails = {
    ...sourceDetails,
    integrationId: integration.integration_id,
    providerCode: integration.provider_code,
    duplicateWarning: dupCheck.hasDuplicates,
    duplicateMatches: dupCheck.matches || [],
    unassignedReason
  };

  const companyName = fields.company_name || fields.companyName || fields.Company || null;
  const businessType = companyName ? 'B2B' : (fields.business_type || fields.businessType || 'B2C');

  const leadPayload = {
    ...fields,
    company_name: companyName,
    companyName,
    businessType,
    sourceId,
    source: sourceName,
    ownerUserId,
    captureMethod: options.captureMethod || (integration.provider_code === 'website_form' ? 'website' : 'api'),
    sourceDetails: enrichedSourceDetails,
    externalId: externalId || null,
    integrationId: integration.integration_id
  };

  const createRes = await crmRepository.createLead(tenantAuth, leadPayload);
  const createdLead = createRes.rows[0];
  const leadId = createdLead.lead_id || createdLead.id;

  // 7. Advance Round Robin ONLY after lead is successfully created
  if (pendingRoundRobin && leadId) {
    try {
      await crmRepository.assignLeadRoundRobin(tenantAuth, leadId);
    } catch (rrErr) {
      console.warn('[createLeadFromIntegration] Round Robin assignment warning:', rrErr.message);
    }
  }

  // 8. Record processed event
  await integrationsRepository.recordIntegrationEvent(pool, {
    integration_id: integration.integration_id,
    idempotency_key: idempotencyKey,
    status: 'processed',
    payload_redacted: redactPayload(fields),
    lead_id: leadId,
    signature_valid: options.signatureValid !== undefined ? options.signatureValid : true,
    source_ip: clientIp
  });

  // 9. Update integration to active upon receiving & processing a real event
  await integrationsRepository.updateIntegrationStatusAndError(
    pool,
    integration.integration_id,
    'active',
    null
  );

  return {
    success: true,
    leadId,
    status: 'processed',
    duplicate: false,
    duplicateWarning: dupCheck.hasDuplicates
  };
}

async function retryFailedEvent(tenantAuth, eventId) {
  const pool = tenantAuth.tenantPool;
  const { rows } = await pool.query(
    'SELECT * FROM integration_events WHERE event_id = $1',
    [eventId]
  );
  if (rows.length === 0) {
    throw ApiError.notFound('Integration event not found', 'EVENT_NOT_FOUND');
  }

  const event = rows[0];
  if (event.status === 'processed') {
    return { success: true, message: 'Event is already processed', leadId: event.lead_id };
  }

  const integration = await integrationsRepository.getIntegrationById(tenantAuth, event.integration_id);
  if (!integration) {
    throw ApiError.notFound('Associated integration not found', 'INTEGRATION_NOT_FOUND');
  }

  try {
    const res = await createLeadFromIntegration(
      tenantAuth,
      integration,
      {
        fields: event.payload_redacted,
        idempotencyKey: event.idempotency_key,
        externalId: event.idempotency_key
      },
      { clientIp: event.source_ip, signatureValid: true, isRetry: true }
    );
    return res;
  } catch (err) {
    await pool.query(
      `UPDATE integration_events
       SET attempts = attempts + 1,
           error_code = $2,
           error_message = $3,
           next_retry_at = NOW() + INTERVAL '10 minutes'
       WHERE event_id = $1`,
      [eventId, err.code || 'RETRY_FAILED', err.message]
    );
    throw err;
  }
}

module.exports = {
  createLeadFromIntegration,
  retryFailedEvent,
  redactPayload
};
