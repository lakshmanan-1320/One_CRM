/**
 * src/modules/sms/sms.repository.js
 *
 * Master DB access for SMS:
 *   - tenant_sms_configs   one SMS account per company
 *   - tenant_sms_templates approved message templates per company
 *   - sms_outbox           delivery queue (same state machine as the email outbox)
 *       PENDING ──claim──▶ SENDING ──ok──▶ SENT
 *                             ├─retryable──▶ PENDING (backoff)
 *                             └─permanent / attempts exhausted──▶ FAILED
 */

const masterDb = require('../../infrastructure/masterDb');

// ── Companies & entitlements ─────────────────────────────────────────────────

/** All client companies with their SMS module flag and setup summary (SMS-enabled first). */
async function listTenants() {
  const { rows } = await masterDb.query(
    `SELECT t.tenant_id, t.tenant_name, t.company_code, t.tenant_status,
            COALESCE(
              (SELECT CASE WHEN md.code = 'comm_sms_bulksms' THEN 'bulksms'
                           WHEN md.code = 'comm_sms_msg91' THEN 'msg91'
                           ELSE c.provider_key END
                 FROM public.tenant_features tf
                 JOIN public.module_definitions md ON (tf.module_id = md.id OR tf.feature_code = md.code)
                WHERE tf.tenant_id = t.tenant_id AND tf.enabled = true AND md.active = true AND md.code LIKE 'comm_sms_%'
                ORDER BY md.sort_order ASC LIMIT 1),
              c.provider_key,
              'bulksms'
            ) AS provider_key,
            c.sender_id,
            CASE 
              WHEN c.provider_key IS NOT NULL AND c.provider_key <> COALESCE(
                (SELECT CASE WHEN md.code = 'comm_sms_bulksms' THEN 'bulksms'
                             WHEN md.code = 'comm_sms_msg91' THEN 'msg91'
                             ELSE c.provider_key END
                   FROM public.tenant_features tf
                   JOIN public.module_definitions md ON (tf.module_id = md.id OR tf.feature_code = md.code)
                  WHERE tf.tenant_id = t.tenant_id AND tf.enabled = true AND md.active = true AND md.code LIKE 'comm_sms_%'
                  ORDER BY md.sort_order ASC LIMIT 1), c.provider_key) THEN 'draft'
              ELSE c.status
            END AS status,
            c.last_error, c.last_validated_at, c.updated_at,
            EXISTS (
              SELECT 1 FROM public.tenant_features tf
              JOIN public.module_definitions md ON (tf.module_id = md.id OR tf.feature_code = md.code)
              WHERE tf.tenant_id = t.tenant_id AND tf.enabled = true AND md.active = true AND md.code = 'comm_sms'
            ) AS sms_enabled,
            (SELECT COUNT(*)::int FROM public.tenant_sms_templates st
              WHERE st.tenant_id = t.tenant_id AND st.is_active = true) AS template_count
       FROM public.tenants t
       LEFT JOIN public.tenant_sms_configs c ON c.tenant_id = t.tenant_id
      ORDER BY sms_enabled DESC, t.tenant_name ASC`
  );
  return rows;
}

async function findTenant(tenantId) {
  const { rows } = await masterDb.query(
    'SELECT tenant_id, tenant_name, company_code, tenant_status FROM public.tenants WHERE tenant_id = $1',
    [tenantId]
  );
  return rows[0] || null;
}

/** Which of `codes` are enabled (and active in the catalogue) for the tenant. */
/** Finds which comm_sms_* provider feature code is enabled for the tenant. */
async function findEntitledProviderCode(tenantId) {
  const { rows } = await masterDb.query(
    `SELECT md.code
       FROM public.module_definitions md
       JOIN public.tenant_features tf ON (tf.module_id = md.id OR tf.feature_code = md.code)
      WHERE tf.tenant_id = $1 AND tf.enabled = true AND md.active = true AND md.code LIKE 'comm_sms_%'
      ORDER BY md.sort_order ASC, md.code ASC
      LIMIT 1`,
    [tenantId]
  );
  return rows[0]?.code || null;
}

async function syncTenantConfigProvider(tenantId, providerKey, { status = 'draft', lastError = null } = {}) {
  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_sms_configs AS c
       (tenant_id, provider_key, credentials_encrypted, sender_id, default_country_code, status, last_error)
     VALUES ($1, $2, '', 'CRM', '91', $3, $4)
     ON CONFLICT (tenant_id) DO UPDATE SET
       provider_key = EXCLUDED.provider_key,
       status = EXCLUDED.status,
       last_validated_at = NULL,
       activated_at = NULL,
       last_error = EXCLUDED.last_error,
       updated_at = NOW()
     RETURNING ${CONFIG_COLUMNS}`,
    [tenantId, providerKey, status, lastError]
  );
  return rows[0] || null;
}

async function findEnabledFeatureCodes(tenantId, codes) {
  const { rows } = await masterDb.query(
    `SELECT DISTINCT md.code
       FROM public.module_definitions md
       JOIN public.tenant_features tf ON (tf.module_id = md.id OR tf.feature_code = md.code)
      WHERE tf.tenant_id = $1 AND tf.enabled = true AND md.active = true AND md.code = ANY($2::text[])`,
    [tenantId, codes]
  );
  return new Set(rows.map((row) => row.code));
}

// ── SMS account (one per company) ────────────────────────────────────────────

const CONFIG_COLUMNS = `
  c.tenant_id, c.provider_key, c.credentials_encrypted, c.sender_id, c.dlt_entity_id,
  c.default_country_code, c.status, c.last_validated_at, c.last_error, c.activated_at,
  c.activated_by, c.updated_by, c.created_at, c.updated_at
`;

async function findConfig(tenantId) {
  const { rows } = await masterDb.query(
    `SELECT ${CONFIG_COLUMNS} FROM public.tenant_sms_configs c WHERE c.tenant_id = $1`,
    [tenantId]
  );
  return rows[0] || null;
}

async function upsertConfig(tenantId, config) {
  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_sms_configs AS c
       (tenant_id, provider_key, credentials_encrypted, sender_id, dlt_entity_id,
        default_country_code, status, last_validated_at, last_error, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (tenant_id) DO UPDATE SET
       provider_key = EXCLUDED.provider_key,
       credentials_encrypted = EXCLUDED.credentials_encrypted,
       sender_id = EXCLUDED.sender_id,
       dlt_entity_id = EXCLUDED.dlt_entity_id,
       default_country_code = EXCLUDED.default_country_code,
       status = EXCLUDED.status,
       last_validated_at = EXCLUDED.last_validated_at,
       last_error = EXCLUDED.last_error,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING ${CONFIG_COLUMNS}`,
    [
      tenantId,
      config.providerKey,
      config.credentialsEncrypted,
      config.senderId,
      config.dltEntityId || null,
      config.defaultCountryCode,
      config.status,
      config.lastValidatedAt || null,
      config.lastError || null,
      config.updatedBy || null,
    ]
  );
  return rows[0];
}

/** Partial status update; `activatedBy` is only written when provided. */
async function updateConfigStatus(tenantId, { status, lastError = null, validatedNow = false, activatedBy }) {
  const { rows } = await masterDb.query(
    `UPDATE public.tenant_sms_configs c SET
       status = $2,
       last_error = $3,
       last_validated_at = CASE WHEN $4 THEN NOW() ELSE c.last_validated_at END,
       activated_at = CASE WHEN $2 = 'active' AND $5::uuid IS NOT NULL THEN NOW() ELSE c.activated_at END,
       activated_by = COALESCE($5::uuid, c.activated_by),
       updated_at = NOW()
     WHERE c.tenant_id = $1
     RETURNING ${CONFIG_COLUMNS}`,
    [tenantId, status, lastError, validatedNow, activatedBy || null]
  );
  return rows[0] || null;
}

async function removeConfig(tenantId) {
  await masterDb.query('DELETE FROM public.tenant_sms_configs WHERE tenant_id = $1', [tenantId]);
}

// ── Message templates ────────────────────────────────────────────────────────

const TEMPLATE_COLUMNS = `
  template_id, tenant_id, provider_template_id, dlt_template_id, name, body,
  variables, is_active, created_at, updated_at
`;

async function listTemplates(tenantId, { activeOnly = false } = {}) {
  const { rows } = await masterDb.query(
    `SELECT ${TEMPLATE_COLUMNS} FROM public.tenant_sms_templates
      WHERE tenant_id = $1 ${activeOnly ? 'AND is_active = true' : ''}
      ORDER BY name ASC`,
    [tenantId]
  );
  return rows;
}

async function findTemplate(tenantId, templateId) {
  const { rows } = await masterDb.query(
    `SELECT ${TEMPLATE_COLUMNS} FROM public.tenant_sms_templates WHERE tenant_id = $1 AND template_id = $2`,
    [tenantId, templateId]
  );
  return rows[0] || null;
}

async function findTemplateByProviderId(tenantId, providerTemplateId) {
  const { rows } = await masterDb.query(
    `SELECT ${TEMPLATE_COLUMNS} FROM public.tenant_sms_templates WHERE tenant_id = $1 AND provider_template_id = $2`,
    [tenantId, providerTemplateId]
  );
  return rows[0] || null;
}

async function createTemplate(tenantId, template) {
  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_sms_templates
       (tenant_id, provider_template_id, dlt_template_id, name, body, variables, is_active)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
     RETURNING ${TEMPLATE_COLUMNS}`,
    [
      tenantId,
      template.providerTemplateId,
      template.dltTemplateId || null,
      template.name,
      template.body || '',
      JSON.stringify(template.variables || []),
      template.isActive !== false,
    ]
  );
  return rows[0];
}

async function updateTemplate(tenantId, templateId, changes) {
  const { rows } = await masterDb.query(
    `UPDATE public.tenant_sms_templates SET
       name = COALESCE($3, name),
       dlt_template_id = COALESCE($4, dlt_template_id),
       variables = COALESCE($5::jsonb, variables),
       is_active = COALESCE($6, is_active),
       body = COALESCE($7, body),
       updated_at = NOW()
     WHERE tenant_id = $1 AND template_id = $2
     RETURNING ${TEMPLATE_COLUMNS}`,
    [
      tenantId,
      templateId,
      changes.name ?? null,
      changes.dltTemplateId ?? null,
      changes.variables ? JSON.stringify(changes.variables) : null,
      typeof changes.isActive === 'boolean' ? changes.isActive : null,
      changes.body ?? null,
    ]
  );
  return rows[0] || null;
}

async function removeTemplate(tenantId, templateId) {
  const { rowCount } = await masterDb.query(
    'DELETE FROM public.tenant_sms_templates WHERE tenant_id = $1 AND template_id = $2',
    [tenantId, templateId]
  );
  return rowCount > 0;
}

// ── Delivery queue ───────────────────────────────────────────────────────────

const OUTBOX_COLUMNS = `
  sms_id, tenant_id, message_id, payload, status, attempts, max_attempts,
  next_attempt_at, locked_by, locked_until, last_error, provider_request_id, sent_at, created_at
`;

async function insertOutbox({ tenantId, messageId, payload, maxAttempts = 3 }) {
  const { rows } = await masterDb.query(
    `INSERT INTO public.sms_outbox (tenant_id, message_id, payload, max_attempts)
     VALUES ($1, $2, $3::jsonb, $4)
     RETURNING ${OUTBOX_COLUMNS}`,
    [tenantId, messageId, JSON.stringify(payload || {}), maxAttempts]
  );
  return rows[0];
}

/** Rows whose worker died mid-send go back to PENDING (or FAILED when out of attempts). */
async function recoverStaleOutbox() {
  const { rows } = await masterDb.query(
    `UPDATE public.sms_outbox
        SET status = CASE WHEN attempts >= max_attempts THEN 'FAILED' ELSE 'PENDING' END,
            last_error = COALESCE(last_error, 'Worker stopped while sending.'),
            locked_by = NULL, locked_until = NULL, next_attempt_at = NOW()
      WHERE status = 'SENDING' AND locked_until < NOW()
      RETURNING ${OUTBOX_COLUMNS}`
  );
  return rows;
}

/** Atomically claims due rows; SKIP LOCKED keeps concurrent workers disjoint. */
async function claimOutboxBatch({ batchSize, workerId, lockTimeoutMs }) {
  const { rows } = await masterDb.query(
    `WITH due AS (
       SELECT sms_id FROM public.sms_outbox
        WHERE status = 'PENDING' AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at, created_at
        LIMIT $1
        FOR UPDATE SKIP LOCKED
     )
     UPDATE public.sms_outbox o
        SET status = 'SENDING', attempts = o.attempts + 1, locked_by = $2,
            locked_until = NOW() + make_interval(secs => $3::double precision / 1000)
       FROM due
      WHERE o.sms_id = due.sms_id
      RETURNING ${OUTBOX_COLUMNS.split(',').map((c) => `o.${c.trim()}`).join(', ')}`,
    [batchSize, workerId, lockTimeoutMs]
  );
  return rows;
}

async function markOutboxSent(smsId, workerId, providerRequestId) {
  await masterDb.query(
    `UPDATE public.sms_outbox
        SET status = 'SENT', provider_request_id = $3, sent_at = NOW(), last_error = NULL,
            locked_by = NULL, locked_until = NULL
      WHERE sms_id = $1 AND status = 'SENDING' AND locked_by = $2`,
    [smsId, workerId, providerRequestId]
  );
}

async function markOutboxRetry(smsId, workerId, { error, nextAttemptAt }) {
  await masterDb.query(
    `UPDATE public.sms_outbox
        SET status = 'PENDING', last_error = $3, next_attempt_at = $4, locked_by = NULL, locked_until = NULL
      WHERE sms_id = $1 AND status = 'SENDING' AND locked_by = $2`,
    [smsId, workerId, error, nextAttemptAt]
  );
}

async function markOutboxFailed(smsId, workerId, error) {
  await masterDb.query(
    `UPDATE public.sms_outbox
        SET status = 'FAILED', last_error = $3, locked_by = NULL, locked_until = NULL
      WHERE sms_id = $1 AND status = 'SENDING' AND locked_by = $2`,
    [smsId, workerId, error]
  );
}

/** Tenants with messages sent recently enough to still need a delivery result. */
async function findTenantsWithRecentSends(hours) {
  const { rows } = await masterDb.query(
    `SELECT DISTINCT tenant_id FROM public.sms_outbox
      WHERE status = 'SENT' AND sent_at > NOW() - make_interval(hours => $1::int)`,
    [hours]
  );
  return rows.map((row) => row.tenant_id);
}

module.exports = {
  listTenants,
  findTenant,
  findEntitledProviderCode,
  syncTenantConfigProvider,
  findEnabledFeatureCodes,
  findConfig,
  upsertConfig,
  updateConfigStatus,
  removeConfig,
  listTemplates,
  findTemplate,
  findTemplateByProviderId,
  createTemplate,
  updateTemplate,
  removeTemplate,
  insertOutbox,
  recoverStaleOutbox,
  claimOutboxBatch,
  markOutboxSent,
  markOutboxRetry,
  markOutboxFailed,
  findTenantsWithRecentSends,
};
