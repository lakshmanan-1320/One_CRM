/**
 * backend/src/modules/crm/repositories/integrations.repository.js
 *
 * Repository for tenant integration management, secrets at rest, and event logs.
 */

const masterDb = require('../../../infrastructure/masterDb');
const { encryptSecret, decryptSecret } = require('../../../common/utils/integrationCrypto');

async function checkIntegrationsSchema(pool) {
  try {
    const res = await pool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name IN ('integration_secrets', 'integration_events')`
    );
    return res.rowCount >= 2;
  } catch (err) {
    return false;
  }
}

async function listIntegrations(auth) {
  const pool = auth.tenantPool;
  const sql = `
    SELECT
      i.integration_id,
      i.provider_code,
      i.name,
      i.status,
      i.lead_source_id,
      ls.name AS lead_source_name,
      i.assignment_mode,
      i.assignment_config,
      i.field_mapping,
      i.allowed_domains,
      i.config,
      i.public_key,
      i.last_event_at,
      i.last_error,
      i.is_active,
      i.created_at,
      i.updated_at,
      s.masked_tail,
      s.rotated_at AS secret_rotated_at
    FROM integrations i
    LEFT JOIN lead_sources ls ON ls.lead_source_id = i.lead_source_id
    LEFT JOIN integration_secrets s ON s.integration_id = i.integration_id AND s.kind = 'signing_secret'
    ORDER BY i.created_at DESC
  `;
  const { rows } = await pool.query(sql);
  return rows;
}

async function getIntegrationById(auth, integrationId) {
  const pool = auth.tenantPool;
  const sql = `
    SELECT
      i.*,
      ls.name AS lead_source_name,
      s.masked_tail,
      s.rotated_at AS secret_rotated_at
    FROM integrations i
    LEFT JOIN lead_sources ls ON ls.lead_source_id = i.lead_source_id
    LEFT JOIN integration_secrets s ON s.integration_id = i.integration_id AND s.kind = 'signing_secret'
    WHERE i.integration_id = $1
  `;
  const { rows } = await pool.query(sql, [integrationId]);
  return rows[0] || null;
}

async function getIntegrationByPublicKey(pool, publicKey) {
  const sql = `
    SELECT i.*, ls.name AS lead_source_name
    FROM integrations i
    LEFT JOIN lead_sources ls ON ls.lead_source_id = i.lead_source_id
    WHERE i.public_key = $1
    LIMIT 1
  `;
  const { rows } = await pool.query(sql, [publicKey]);
  return rows[0] || null;
}

async function createIntegration(auth, data) {
  const pool = auth.tenantPool;
  const sql = `
    INSERT INTO integrations (
      provider_code,
      provider,
      integration_type,
      name,
      status,
      lead_source_id,
      assignment_mode,
      assignment_config,
      field_mapping,
      allowed_domains,
      config,
      public_key,
      created_by,
      is_active
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    RETURNING *
  `;
  const params = [
    data.provider_code,
    data.provider_code,
    data.provider_code,
    data.name,
    data.status || 'not_configured',
    data.lead_source_id || null,
    data.assignment_mode || 'unassigned',
    JSON.stringify(data.assignment_config || {}),
    JSON.stringify(data.field_mapping || {}),
    data.allowed_domains || [],
    JSON.stringify(data.config || {}),
    data.public_key || null,
    auth.userId || null,
    data.is_active !== undefined ? Boolean(data.is_active) : true
  ];

  const { rows } = await pool.query(sql, params);
  const integration = rows[0];

  // Also register public key in Master DB integration_key_lookup
  if (integration.public_key && auth.tenantId) {
    await masterDb.query(
      `INSERT INTO integration_key_lookup (public_key, tenant_id, integration_id, provider_code)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (public_key) DO NOTHING`,
      [integration.public_key, auth.tenantId, integration.integration_id, integration.provider_code]
    );
  }

  return integration;
}

async function updateIntegration(auth, integrationId, data) {
  const pool = auth.tenantPool;
  const sql = `
    UPDATE integrations
    SET
      name = COALESCE($2, name),
      lead_source_id = CASE WHEN $3::uuid IS NOT NULL THEN $3::uuid ELSE lead_source_id END,
      assignment_mode = COALESCE($4, assignment_mode),
      assignment_config = CASE WHEN $5::jsonb IS NOT NULL THEN $5::jsonb ELSE assignment_config END,
      field_mapping = CASE WHEN $6::jsonb IS NOT NULL THEN $6::jsonb ELSE field_mapping END,
      allowed_domains = CASE WHEN $7::text[] IS NOT NULL THEN $7::text[] ELSE allowed_domains END,
      config = CASE WHEN $8::jsonb IS NOT NULL THEN $8::jsonb ELSE config END,
      status = COALESCE($9, status),
      is_active = CASE WHEN $10::boolean IS NOT NULL THEN $10::boolean ELSE is_active END,
      updated_at = NOW()
    WHERE integration_id = $1
    RETURNING *
  `;
  const params = [
    integrationId,
    data.name || null,
    data.lead_source_id || null,
    data.assignment_mode || null,
    data.assignment_config ? JSON.stringify(data.assignment_config) : null,
    data.field_mapping ? JSON.stringify(data.field_mapping) : null,
    data.allowed_domains || null,
    data.config ? JSON.stringify(data.config) : null,
    data.status || null,
    data.is_active !== undefined ? Boolean(data.is_active) : null
  ];
  const { rows } = await pool.query(sql, params);
  return rows[0] || null;
}

async function updateIntegrationStatusAndError(pool, integrationId, status, lastError = null) {
  const sql = `
    UPDATE integrations
    SET
      status = COALESCE($2, status),
      last_error = $3,
      last_event_at = NOW(),
      updated_at = NOW()
    WHERE integration_id = $1
    RETURNING *
  `;
  const { rows } = await pool.query(sql, [integrationId, status, lastError]);
  return rows[0] || null;
}

async function deleteIntegration(auth, integrationId) {
  const pool = auth.tenantPool;
  // Get public key before delete to clean lookup in master
  const { rows: curr } = await pool.query(
    'SELECT public_key FROM integrations WHERE integration_id = $1',
    [integrationId]
  );
  if (curr.length > 0 && curr[0].public_key) {
    await masterDb.query(
      'DELETE FROM integration_key_lookup WHERE public_key = $1',
      [curr[0].public_key]
    );
  }

  const { rows } = await pool.query(
    'DELETE FROM integrations WHERE integration_id = $1 RETURNING *',
    [integrationId]
  );
  return rows[0] || null;
}

async function getIntegrationSecrets(pool, integrationId, kind = 'signing_secret') {
  const sql = `
    SELECT * FROM integration_secrets
    WHERE integration_id = $1 AND kind = $2
  `;
  const { rows } = await pool.query(sql, [integrationId, kind]);
  return rows[0] || null;
}

async function saveIntegrationSecret(pool, integrationId, secretData, kind = 'signing_secret') {
  const sql = `
    INSERT INTO integration_secrets (
      integration_id, kind, ciphertext, iv, tag, key_version, masked_tail, rotated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
    ON CONFLICT (integration_id, kind) DO UPDATE SET
      ciphertext = EXCLUDED.ciphertext,
      iv = EXCLUDED.iv,
      tag = EXCLUDED.tag,
      key_version = EXCLUDED.key_version,
      masked_tail = EXCLUDED.masked_tail,
      rotated_at = NOW()
    RETURNING *
  `;
  const params = [
    integrationId,
    kind,
    secretData.ciphertext,
    secretData.iv,
    secretData.tag,
    secretData.keyVersion || 'v1',
    secretData.maskedTail
  ];
  const { rows } = await pool.query(sql, params);
  return rows[0];
}

async function rotateIntegrationSecret(pool, integrationId, newSecretData, gracePeriodMinutes = 10, kind = 'signing_secret') {
  const current = await getIntegrationSecrets(pool, integrationId, kind);
  const graceExpiresAt = new Date(Date.now() + gracePeriodMinutes * 60 * 1000);

  const sql = `
    INSERT INTO integration_secrets (
      integration_id, kind, ciphertext, iv, tag, key_version, masked_tail,
      previous_ciphertext, previous_iv, previous_tag, previous_expires_at, rotated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
    ON CONFLICT (integration_id, kind) DO UPDATE SET
      previous_ciphertext = integration_secrets.ciphertext,
      previous_iv = integration_secrets.iv,
      previous_tag = integration_secrets.tag,
      previous_expires_at = $11,
      ciphertext = EXCLUDED.ciphertext,
      iv = EXCLUDED.iv,
      tag = EXCLUDED.tag,
      key_version = EXCLUDED.key_version,
      masked_tail = EXCLUDED.masked_tail,
      rotated_at = NOW()
    RETURNING *
  `;
  const params = [
    integrationId,
    kind,
    newSecretData.ciphertext,
    newSecretData.iv,
    newSecretData.tag,
    newSecretData.keyVersion || 'v1',
    newSecretData.maskedTail,
    current?.ciphertext || null,
    current?.iv || null,
    current?.tag || null,
    graceExpiresAt
  ];
  const { rows } = await pool.query(sql, params);
  return rows[0];
}

async function revokeIntegrationKey(pool, integrationId) {
  const { rows } = await pool.query(
    'SELECT public_key FROM integrations WHERE integration_id = $1',
    [integrationId]
  );
  if (rows.length > 0 && rows[0].public_key) {
    await masterDb.query(
      'UPDATE integration_key_lookup SET revoked_at = NOW() WHERE public_key = $1',
      [rows[0].public_key]
    );
  }
  await pool.query(
    `UPDATE integrations SET public_key = NULL, is_active = false, status = 'error', last_error = 'Key revoked by administrator' WHERE integration_id = $1`,
    [integrationId]
  );
  return true;
}

async function regenerateIntegrationKey(pool, integrationId, newPublicKey, tenantId) {
  const { rows } = await pool.query(
    'SELECT public_key, provider_code FROM integrations WHERE integration_id = $1',
    [integrationId]
  );
  if (rows.length > 0 && rows[0].public_key) {
    await masterDb.query(
      'UPDATE integration_key_lookup SET revoked_at = NOW() WHERE public_key = $1',
      [rows[0].public_key]
    );
  }
  if (tenantId && newPublicKey) {
    await masterDb.query(
      `INSERT INTO integration_key_lookup (public_key, tenant_id, integration_id, provider_code)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (public_key) DO NOTHING`,
      [newPublicKey, tenantId, integrationId, rows[0]?.provider_code || 'website_form']
    );
  }
  const { rows: updated } = await pool.query(
    `UPDATE integrations
     SET public_key = $2, is_active = true, status = 'configured_untested', last_error = null, updated_at = NOW()
     WHERE integration_id = $1
     RETURNING *`,
    [integrationId, newPublicKey]
  );
  return updated[0];
}

async function recordIntegrationEvent(pool, eventData) {
  // Check if R2 columns exist in integration_events
  let hasR2Cols = false;
  try {
    const { rows } = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'integration_events' AND column_name = 'provider_event_id' LIMIT 1`
    );
    hasR2Cols = rows.length > 0;
  } catch {
    hasR2Cols = false;
  }

  if (hasR2Cols) {
    const sql = `
      INSERT INTO integration_events (
        integration_id, idempotency_key, status, error_code, error_message,
        payload_redacted, lead_id, attempts, next_retry_at, signature_valid, source_ip,
        provider_event_id, provider_payload_hash
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      ON CONFLICT (integration_id, idempotency_key) DO UPDATE SET
        attempts = integration_events.attempts + 1,
        status = EXCLUDED.status,
        lead_id = COALESCE(EXCLUDED.lead_id, integration_events.lead_id),
        error_code = EXCLUDED.error_code,
        error_message = EXCLUDED.error_message,
        next_retry_at = EXCLUDED.next_retry_at,
        provider_event_id = COALESCE(EXCLUDED.provider_event_id, integration_events.provider_event_id),
        provider_payload_hash = COALESCE(EXCLUDED.provider_payload_hash, integration_events.provider_payload_hash)
      RETURNING *
    `;
    const params = [
      eventData.integration_id,
      eventData.idempotency_key,
      eventData.status,
      eventData.error_code || null,
      eventData.error_message || null,
      JSON.stringify(eventData.payload_redacted || {}),
      eventData.lead_id || null,
      eventData.attempts || 1,
      eventData.next_retry_at || null,
      eventData.signature_valid !== undefined ? eventData.signature_valid : null,
      eventData.source_ip || null,
      eventData.provider_event_id || null,
      eventData.provider_payload_hash || null
    ];
    const { rows } = await pool.query(sql, params);
    return rows[0];
  }

  const sql = `
    INSERT INTO integration_events (
      integration_id, idempotency_key, status, error_code, error_message,
      payload_redacted, lead_id, attempts, next_retry_at, signature_valid, source_ip
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    ON CONFLICT (integration_id, idempotency_key) DO UPDATE SET
      attempts = integration_events.attempts + 1,
      status = EXCLUDED.status,
      lead_id = COALESCE(EXCLUDED.lead_id, integration_events.lead_id),
      error_code = EXCLUDED.error_code,
      error_message = EXCLUDED.error_message,
      next_retry_at = EXCLUDED.next_retry_at
    RETURNING *
  `;
  const params = [
    eventData.integration_id,
    eventData.idempotency_key,
    eventData.status,
    eventData.error_code || null,
    eventData.error_message || null,
    JSON.stringify(eventData.payload_redacted || {}),
    eventData.lead_id || null,
    eventData.attempts || 1,
    eventData.next_retry_at || null,
    eventData.signature_valid !== undefined ? eventData.signature_valid : null,
    eventData.source_ip || null
  ];
  const { rows } = await pool.query(sql, params);
  return rows[0];
}

async function getIntegrationEvent(pool, integrationId, idempotencyKey) {
  const sql = `
    SELECT * FROM integration_events
    WHERE integration_id = $1 AND idempotency_key = $2
  `;
  const { rows } = await pool.query(sql, [integrationId, idempotencyKey]);
  return rows[0] || null;
}

async function listIntegrationEvents(auth, integrationId, { limit = 50, offset = 0, status } = {}) {
  const pool = auth.tenantPool;
  let sql = `
    SELECT
      event_id,
      integration_id,
      idempotency_key,
      received_at,
      status,
      error_code,
      error_message,
      payload_redacted,
      lead_id,
      attempts,
      next_retry_at,
      signature_valid,
      source_ip,
      created_at
    FROM integration_events
    WHERE integration_id = $1
  `;
  const params = [integrationId];

  if (status) {
    params.push(status);
    sql += ` AND status = $${params.length}`;
  }

  sql += ` ORDER BY received_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const { rows } = await pool.query(sql, params);
  return rows;
}

// ==========================================
// R2: Integration Connections (OAuth & Token Storage)
// ==========================================

async function saveConnection(pool, data) {
  let accessCipher = null, accessIv = null, accessTag = null, accessKeyVer = 'v1';
  if (data.accessToken) {
    const enc = encryptSecret(data.accessToken);
    accessCipher = enc.ciphertext;
    accessIv = enc.iv;
    accessTag = enc.tag;
    accessKeyVer = enc.keyVersion;
  }

  let refreshCipher = null, refreshIv = null, refreshTag = null, refreshKeyVer = 'v1';
  if (data.refreshToken) {
    const enc = encryptSecret(data.refreshToken);
    refreshCipher = enc.ciphertext;
    refreshIv = enc.iv;
    refreshTag = enc.tag;
    refreshKeyVer = enc.keyVersion;
  }

  const sql = `
    INSERT INTO integration_connections (
      integration_id, external_account_id, external_account_name, scopes,
      access_token_ciphertext, access_token_iv, access_token_tag, access_token_key_version,
      refresh_token_ciphertext, refresh_token_iv, refresh_token_tag, refresh_token_key_version,
      token_expires_at, status, last_refreshed_at, last_error, metadata, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW())
    ON CONFLICT (integration_id, external_account_id) DO UPDATE SET
      external_account_name = COALESCE(EXCLUDED.external_account_name, integration_connections.external_account_name),
      scopes = CASE WHEN array_length(EXCLUDED.scopes, 1) > 0 THEN EXCLUDED.scopes ELSE integration_connections.scopes END,
      access_token_ciphertext = COALESCE(EXCLUDED.access_token_ciphertext, integration_connections.access_token_ciphertext),
      access_token_iv = COALESCE(EXCLUDED.access_token_iv, integration_connections.access_token_iv),
      access_token_tag = COALESCE(EXCLUDED.access_token_tag, integration_connections.access_token_tag),
      access_token_key_version = COALESCE(EXCLUDED.access_token_key_version, integration_connections.access_token_key_version),
      refresh_token_ciphertext = COALESCE(EXCLUDED.refresh_token_ciphertext, integration_connections.refresh_token_ciphertext),
      refresh_token_iv = COALESCE(EXCLUDED.refresh_token_iv, integration_connections.refresh_token_iv),
      refresh_token_tag = COALESCE(EXCLUDED.refresh_token_tag, integration_connections.refresh_token_tag),
      refresh_token_key_version = COALESCE(EXCLUDED.refresh_token_key_version, integration_connections.refresh_token_key_version),
      token_expires_at = COALESCE(EXCLUDED.token_expires_at, integration_connections.token_expires_at),
      status = EXCLUDED.status,
      last_refreshed_at = COALESCE(EXCLUDED.last_refreshed_at, integration_connections.last_refreshed_at),
      last_error = EXCLUDED.last_error,
      metadata = COALESCE(EXCLUDED.metadata, integration_connections.metadata),
      updated_at = NOW()
    RETURNING connection_id, integration_id, external_account_id, external_account_name, scopes, token_expires_at, status, last_refreshed_at, last_error, metadata, created_at, updated_at
  `;
  const params = [
    data.integration_id,
    data.external_account_id,
    data.external_account_name || null,
    data.scopes || [],
    accessCipher,
    accessIv,
    accessTag,
    accessKeyVer,
    refreshCipher,
    refreshIv,
    refreshTag,
    refreshKeyVer,
    data.token_expires_at || null,
    data.status || 'connected',
    data.last_refreshed_at || (data.accessToken ? new Date() : null),
    data.last_error || null,
    JSON.stringify(data.metadata || {})
  ];

  const { rows } = await pool.query(sql, params);
  return rows[0];
}

async function getConnection(pool, integrationId, externalAccountId = null) {
  let sql = `
    SELECT connection_id, integration_id, external_account_id, external_account_name, scopes,
           token_expires_at, status, last_refreshed_at, last_error, metadata, created_at, updated_at
    FROM integration_connections
    WHERE integration_id = $1
  `;
  const params = [integrationId];
  if (externalAccountId) {
    params.push(externalAccountId);
    sql += ` AND external_account_id = $2`;
  }
  sql += ` ORDER BY created_at DESC LIMIT 1`;
  const { rows } = await pool.query(sql, params);
  return rows[0] || null;
}

async function getConnectionDecrypted(pool, integrationId, externalAccountId = null) {
  let sql = `
    SELECT *
    FROM integration_connections
    WHERE integration_id = $1
  `;
  const params = [integrationId];
  if (externalAccountId) {
    params.push(externalAccountId);
    sql += ` AND external_account_id = $2`;
  }
  sql += ` ORDER BY created_at DESC LIMIT 1`;
  const { rows } = await pool.query(sql, params);
  if (rows.length === 0) return null;

  const raw = rows[0];
  let accessToken = null;
  if (raw.access_token_ciphertext) {
    accessToken = decryptSecret({
      ciphertext: raw.access_token_ciphertext,
      iv: raw.access_token_iv,
      tag: raw.access_token_tag
    });
  }

  let refreshToken = null;
  if (raw.refresh_token_ciphertext) {
    refreshToken = decryptSecret({
      ciphertext: raw.refresh_token_ciphertext,
      iv: raw.refresh_token_iv,
      tag: raw.refresh_token_tag
    });
  }

  return {
    connection_id: raw.connection_id,
    integration_id: raw.integration_id,
    external_account_id: raw.external_account_id,
    external_account_name: raw.external_account_name,
    scopes: raw.scopes,
    token_expires_at: raw.token_expires_at,
    status: raw.status,
    last_refreshed_at: raw.last_refreshed_at,
    last_error: raw.last_error,
    metadata: raw.metadata,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
    accessToken,
    refreshToken
  };
}

async function updateConnectionStatus(pool, connectionId, status, lastError = null) {
  const sql = `
    UPDATE integration_connections
    SET status = $2, last_error = $3, updated_at = NOW()
    WHERE connection_id = $1
    RETURNING connection_id, integration_id, external_account_id, status, last_error, updated_at
  `;
  const { rows } = await pool.query(sql, [connectionId, status, lastError]);
  return rows[0] || null;
}

async function deleteConnection(pool, connectionId) {
  const sql = `
    DELETE FROM integration_connections
    WHERE connection_id = $1
    RETURNING connection_id, integration_id, external_account_id
  `;
  const { rows } = await pool.query(sql, [connectionId]);
  return rows[0] || null;
}

// ==========================================
// R2: Integration Sync State (Polling Scheduler)
// ==========================================

async function upsertSyncState(pool, { integrationId, cursorValue, pollIntervalSeconds = 300, metadata = {} }) {
  const sql = `
    INSERT INTO integration_sync_state (
      integration_id, cursor_value, poll_interval_seconds, metadata, updated_at
    )
    VALUES ($1, $2, $3, $4, NOW())
    ON CONFLICT (integration_id) DO UPDATE SET
      cursor_value = COALESCE(EXCLUDED.cursor_value, integration_sync_state.cursor_value),
      poll_interval_seconds = COALESCE(EXCLUDED.poll_interval_seconds, integration_sync_state.poll_interval_seconds),
      metadata = COALESCE(EXCLUDED.metadata, integration_sync_state.metadata),
      updated_at = NOW()
    RETURNING *
  `;
  const { rows } = await pool.query(sql, [
    integrationId,
    cursorValue || null,
    pollIntervalSeconds,
    JSON.stringify(metadata)
  ]);
  return rows[0];
}

async function getSyncState(pool, integrationId) {
  const sql = `
    SELECT * FROM integration_sync_state
    WHERE integration_id = $1
  `;
  const { rows } = await pool.query(sql, [integrationId]);
  return rows[0] || null;
}

async function acquirePendingSyncJob(clientOrPool, lockHolder, lockDurationSeconds = 60) {
  // Uses SELECT ... FOR UPDATE SKIP LOCKED
  const sql = `
    WITH next_job AS (
      SELECT sync_id
      FROM integration_sync_state
      WHERE next_poll_at <= NOW()
        AND (locked_until IS NULL OR locked_until < NOW())
      ORDER BY next_poll_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE integration_sync_state s
    SET
      lock_holder = $1,
      locked_until = NOW() + ($2 || ' seconds')::interval,
      updated_at = NOW()
    FROM next_job
    WHERE s.sync_id = next_job.sync_id
    RETURNING s.*
  `;
  const { rows } = await clientOrPool.query(sql, [lockHolder, lockDurationSeconds]);
  return rows[0] || null;
}

async function completeSyncJob(pool, syncId, { nextPollAt, cursorValue, consecutiveFailures = 0, lastError = null }) {
  const sql = `
    UPDATE integration_sync_state
    SET
      cursor_value = COALESCE($2, cursor_value),
      last_polled_at = NOW(),
      next_poll_at = COALESCE($3, NOW() + (poll_interval_seconds || ' seconds')::interval),
      consecutive_failures = $4,
      last_error = $5,
      lock_holder = NULL,
      locked_until = NULL,
      updated_at = NOW()
    WHERE sync_id = $1
    RETURNING *
  `;
  const { rows } = await pool.query(sql, [
    syncId,
    cursorValue !== undefined ? cursorValue : null,
    nextPollAt || null,
    consecutiveFailures,
    lastError
  ]);
  return rows[0] || null;
}

// ==========================================
// R2: Lead Consents
// ==========================================

async function recordLeadConsent(pool, { leadId, integrationId, consentText, source, metadata = {} }) {
  const sql = `
    INSERT INTO lead_consents (
      lead_id, integration_id, consent_text, source, metadata
    )
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `;
  const { rows } = await pool.query(sql, [
    leadId,
    integrationId || null,
    consentText,
    source,
    JSON.stringify(metadata)
  ]);

  // Also update lead record consent_text & consent_given_at
  await pool.query(
    `UPDATE leads SET consent_text = $2, consent_given_at = NOW() WHERE lead_id = $1`,
    [leadId, consentText]
  ).catch(() => {});

  return rows[0];
}

async function getLeadConsents(pool, leadId) {
  const sql = `
    SELECT * FROM lead_consents
    WHERE lead_id = $1
    ORDER BY consent_given_at DESC
  `;
  const { rows } = await pool.query(sql, [leadId]);
  return rows;
}

module.exports = {
  checkIntegrationsSchema,
  listIntegrations,
  getIntegrationById,
  getIntegrationByPublicKey,
  createIntegration,
  updateIntegration,
  updateIntegrationStatusAndError,
  deleteIntegration,
  getIntegrationSecrets,
  saveIntegrationSecret,
  rotateIntegrationSecret,
  revokeIntegrationKey,
  regenerateIntegrationKey,
  recordIntegrationEvent,
  getIntegrationEvent,
  listIntegrationEvents,
  saveConnection,
  getConnection,
  getConnectionDecrypted,
  updateConnectionStatus,
  deleteConnection,
  upsertSyncState,
  getSyncState,
  acquirePendingSyncJob,
  completeSyncJob,
  recordLeadConsent,
  getLeadConsents
};
