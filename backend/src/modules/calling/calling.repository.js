/**
 * src/modules/calling/calling.repository.js
 *
 * Data access for Calling.
 *   Master DB  - company TCN account, caller lines, each caller's TCN login,
 *                OAuth round trips and the line a caller is online on.
 *   Company DB - call history in the shared activity `calls` table
 *                (functions take the tenant pool explicitly).
 */

const masterDb = require('../../infrastructure/masterDb');

// ── Companies & entitlements ─────────────────────────────────────────────────

/** All client companies with their Calling flag and setup summary (Calling-enabled first). */
async function listTenants() {
  const { rows } = await masterDb.query(
    `SELECT t.tenant_id, t.tenant_name, t.company_code, t.tenant_status,
            c.status, c.updated_at,
            EXISTS (
              SELECT 1 FROM public.tenant_features tf
              JOIN public.module_definitions md ON (tf.module_id = md.id OR tf.feature_code = md.code)
              WHERE tf.tenant_id = t.tenant_id AND tf.enabled = true AND md.active = true AND md.code = 'comm_calling'
            ) AS calling_enabled,
            (SELECT COUNT(*)::int FROM public.tenant_call_lines l
              WHERE l.tenant_id = t.tenant_id AND l.is_active = true) AS line_count,
            (SELECT COUNT(DISTINCT a.user_id)::int FROM public.tenant_call_agents a
              WHERE a.tenant_id = t.tenant_id) AS agent_count
       FROM public.tenants t
       LEFT JOIN public.tenant_call_configs c ON c.tenant_id = t.tenant_id
      ORDER BY calling_enabled DESC, t.tenant_name ASC`
  );
  return rows;
}

async function findTenant(tenantId) {
  const { rows } = await masterDb.query(
    'SELECT tenant_id, tenant_name, company_code, tenant_slug, tenant_status FROM public.tenants WHERE tenant_id = $1',
    [tenantId]
  );
  return rows[0] || null;
}

/** Which of `codes` are enabled (and active in the catalogue) for the tenant. */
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

async function findActiveTenantDomains(tenantId) {
  const { rows } = await masterDb.query(
    "SELECT domain FROM public.tenant_domains WHERE tenant_id = $1 AND domain_status = 'active' ORDER BY is_primary DESC",
    [tenantId]
  );
  return rows.map((row) => String(row.domain || '').toLowerCase()).filter(Boolean);
}

// ── Company TCN account ──────────────────────────────────────────────────────

const CONFIG_COLUMNS = `
  tenant_id, provider_key, client_id, client_secret_encrypted, auth_url, token_url, api_base_url,
  sip_domain, audience, redirect_uri, default_country_code, country_sid, status, activated_at, activated_by,
  updated_by, created_at, updated_at
`;

async function findConfig(tenantId) {
  const { rows } = await masterDb.query(
    `SELECT ${CONFIG_COLUMNS} FROM public.tenant_call_configs WHERE tenant_id = $1`,
    [tenantId]
  );
  return rows[0] || null;
}

async function upsertConfig(tenantId, config) {
  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_call_configs
       (tenant_id, client_id, client_secret_encrypted, auth_url, token_url, api_base_url,
        sip_domain, audience, default_country_code, country_sid, status, updated_by, redirect_uri)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (tenant_id) DO UPDATE SET
       client_id = EXCLUDED.client_id,
       client_secret_encrypted = EXCLUDED.client_secret_encrypted,
       auth_url = EXCLUDED.auth_url,
       token_url = EXCLUDED.token_url,
       api_base_url = EXCLUDED.api_base_url,
       sip_domain = EXCLUDED.sip_domain,
       audience = EXCLUDED.audience,
       default_country_code = EXCLUDED.default_country_code,
       country_sid = EXCLUDED.country_sid,
       redirect_uri = EXCLUDED.redirect_uri,
       status = EXCLUDED.status,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING ${CONFIG_COLUMNS}`,
    [
      tenantId, config.clientId, config.clientSecretEncrypted, config.authUrl, config.tokenUrl,
      config.apiBaseUrl, config.sipDomain, config.audience || null, config.defaultCountryCode,
      config.countrySid, config.status, config.updatedBy || null, config.redirectUri || null,
    ]
  );
  return rows[0];
}

/** `activatedBy` is only written when provided. */
async function updateConfigStatus(tenantId, { status, activatedBy }) {
  const { rows } = await masterDb.query(
    `UPDATE public.tenant_call_configs SET
       status = $2::text,
       activated_at = CASE WHEN $2::text = 'active' AND $3::uuid IS NOT NULL THEN NOW() ELSE activated_at END,
       activated_by = COALESCE($3::uuid, activated_by),
       updated_at = NOW()
     WHERE tenant_id = $1
     RETURNING ${CONFIG_COLUMNS}`,
    [tenantId, status, activatedBy || null]
  );
  return rows[0] || null;
}

async function removeConfig(tenantId) {
  await masterDb.query('DELETE FROM public.tenant_call_configs WHERE tenant_id = $1', [tenantId]);
}

// ── Caller lines ─────────────────────────────────────────────────────────────

const LINE_COLUMNS = `
  line_id, tenant_id, name, caller_id, client_sid, webhook_secret_encrypted,
  is_default, is_active, created_at, updated_at
`;

async function listLines(tenantId, { activeOnly = false } = {}) {
  const { rows } = await masterDb.query(
    `SELECT ${LINE_COLUMNS} FROM public.tenant_call_lines
      WHERE tenant_id = $1 ${activeOnly ? 'AND is_active = true' : ''}
      ORDER BY is_default DESC, name ASC`,
    [tenantId]
  );
  return rows;
}

async function findLine(tenantId, lineId) {
  const { rows } = await masterDb.query(
    `SELECT ${LINE_COLUMNS} FROM public.tenant_call_lines WHERE tenant_id = $1 AND line_id = $2`,
    [tenantId, lineId]
  );
  return rows[0] || null;
}

async function createLine(tenantId, line) {
  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_call_lines
       (tenant_id, name, caller_id, client_sid, webhook_secret_encrypted, is_default, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${LINE_COLUMNS}`,
    [tenantId, line.name, line.callerId, line.clientSid, line.webhookSecretEncrypted || null,
      Boolean(line.isDefault), line.isActive !== false]
  );
  return rows[0];
}

async function updateLine(tenantId, lineId, changes) {
  const { rows } = await masterDb.query(
    `UPDATE public.tenant_call_lines SET
       name = COALESCE($3, name),
       caller_id = COALESCE($4, caller_id),
       client_sid = COALESCE($5, client_sid),
       webhook_secret_encrypted = COALESCE($6, webhook_secret_encrypted),
       is_default = COALESCE($7, is_default),
       is_active = COALESCE($8, is_active),
       updated_at = NOW()
     WHERE tenant_id = $1 AND line_id = $2
     RETURNING ${LINE_COLUMNS}`,
    [
      tenantId, lineId, changes.name ?? null, changes.callerId ?? null, changes.clientSid ?? null,
      changes.webhookSecretEncrypted ?? null,
      typeof changes.isDefault === 'boolean' ? changes.isDefault : null,
      typeof changes.isActive === 'boolean' ? changes.isActive : null,
    ]
  );
  return rows[0] || null;
}

/** Only one default line per company. */
async function clearDefaultLine(tenantId, exceptLineId) {
  await masterDb.query(
    'UPDATE public.tenant_call_lines SET is_default = false WHERE tenant_id = $1 AND line_id <> $2',
    [tenantId, exceptLineId]
  );
}

async function removeLine(tenantId, lineId) {
  const { rowCount } = await masterDb.query(
    'DELETE FROM public.tenant_call_lines WHERE tenant_id = $1 AND line_id = $2',
    [tenantId, lineId]
  );
  return rowCount > 0;
}

// ── Callers' TCN logins ──────────────────────────────────────────────────────

const AGENT_COLUMNS = `
  connection_id, tenant_id, user_id, line_id, agent_sid, hunt_group_sid, access_token_encrypted,
  refresh_token_encrypted, token_expires_at, last_error, connected_at, updated_at
`;

async function listAgentConnections(tenantId, { userId } = {}) {
  const { rows } = await masterDb.query(
    `SELECT ${AGENT_COLUMNS} FROM public.tenant_call_agents
      WHERE tenant_id = $1 ${userId ? 'AND user_id = $2' : ''}
      ORDER BY connected_at DESC`,
    userId ? [tenantId, userId] : [tenantId]
  );
  return rows;
}

async function findAgentConnection(tenantId, userId, lineId) {
  const { rows } = await masterDb.query(
    `SELECT ${AGENT_COLUMNS} FROM public.tenant_call_agents
      WHERE tenant_id = $1 AND user_id = $2 AND line_id = $3`,
    [tenantId, userId, lineId]
  );
  return rows[0] || null;
}

async function upsertAgentConnection(tenantId, connection) {
  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_call_agents
       (tenant_id, user_id, line_id, agent_sid, hunt_group_sid, access_token_encrypted,
        refresh_token_encrypted, token_expires_at, last_error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + make_interval(secs => $8::int), NULL)
     ON CONFLICT (user_id, line_id) DO UPDATE SET
       tenant_id = EXCLUDED.tenant_id,
       agent_sid = EXCLUDED.agent_sid,
       hunt_group_sid = EXCLUDED.hunt_group_sid,
       access_token_encrypted = EXCLUDED.access_token_encrypted,
       refresh_token_encrypted = EXCLUDED.refresh_token_encrypted,
       token_expires_at = EXCLUDED.token_expires_at,
       last_error = NULL,
       connected_at = NOW(),
       updated_at = NOW()
     RETURNING ${AGENT_COLUMNS}`,
    [
      tenantId, connection.userId, connection.lineId, connection.agentSid, connection.huntGroupSid,
      connection.accessTokenEncrypted, connection.refreshTokenEncrypted, connection.expiresIn,
    ]
  );
  return rows[0];
}

/** After a token refresh; a rotated refresh token replaces the old one. */
async function updateAgentTokens(connectionId, { accessTokenEncrypted, refreshTokenEncrypted, expiresIn }) {
  await masterDb.query(
    `UPDATE public.tenant_call_agents SET
       access_token_encrypted = $2,
       refresh_token_encrypted = COALESCE($3, refresh_token_encrypted),
       token_expires_at = NOW() + make_interval(secs => $4::int),
       last_error = NULL,
       updated_at = NOW()
     WHERE connection_id = $1`,
    [connectionId, accessTokenEncrypted, refreshTokenEncrypted || null, expiresIn]
  );
}

async function setAgentHuntGroup(connectionId, huntGroupSid) {
  await masterDb.query(
    'UPDATE public.tenant_call_agents SET hunt_group_sid = $2, updated_at = NOW() WHERE connection_id = $1',
    [connectionId, String(huntGroupSid)]
  );
}

async function setAgentError(connectionId, message) {
  await masterDb.query(
    'UPDATE public.tenant_call_agents SET last_error = $2, updated_at = NOW() WHERE connection_id = $1',
    [connectionId, message]
  );
}

async function removeAgentConnection(tenantId, userId, lineId) {
  const { rowCount } = await masterDb.query(
    'DELETE FROM public.tenant_call_agents WHERE tenant_id = $1 AND user_id = $2 AND line_id = $3',
    [tenantId, userId, lineId]
  );
  return rowCount > 0;
}

// ── OAuth round trip ─────────────────────────────────────────────────────────

async function saveOAuthState({ stateHash, tenantId, userId, lineId, returnOrigin }) {
  await masterDb.query('DELETE FROM public.call_oauth_states WHERE expires_at < NOW()');
  await masterDb.query(
    `INSERT INTO public.call_oauth_states (state_hash, tenant_id, user_id, line_id, return_origin, expires_at)
     VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '10 minutes')`,
    [stateHash, tenantId, userId, lineId, returnOrigin || null]
  );
}

/** One-time use: deletes and returns the state when still valid. */
async function consumeOAuthState(stateHash) {
  const { rows } = await masterDb.query(
    `DELETE FROM public.call_oauth_states WHERE state_hash = $1 AND expires_at > NOW()
     RETURNING tenant_id, user_id, line_id, return_origin`,
    [stateHash]
  );
  return rows[0] || null;
}

// ── The line a caller is online on ───────────────────────────────────────────

async function saveAgentSession({ tenantId, userId, lineId, voiceSessionSid }) {
  await masterDb.query(
    `INSERT INTO public.call_agent_sessions (tenant_id, user_id, line_id, voice_session_sid)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, user_id) DO UPDATE SET
       line_id = EXCLUDED.line_id, voice_session_sid = EXCLUDED.voice_session_sid, started_at = NOW()`,
    [tenantId, userId, lineId, String(voiceSessionSid)]
  );
}

async function findAgentSession(tenantId, userId) {
  const { rows } = await masterDb.query(
    'SELECT tenant_id, user_id, line_id, voice_session_sid, started_at FROM public.call_agent_sessions WHERE tenant_id = $1 AND user_id = $2',
    [tenantId, userId]
  );
  return rows[0] || null;
}

async function removeAgentSession(tenantId, userId) {
  await masterDb.query('DELETE FROM public.call_agent_sessions WHERE tenant_id = $1 AND user_id = $2', [tenantId, userId]);
}

// ── Webhooks, routing, extensions ────────────────────────────────────────────

/** Active lines that have a webhook secret (TCN identifies itself with one). */
async function listLinesWithWebhookSecret() {
  const { rows } = await masterDb.query(
    `SELECT line_id, tenant_id, webhook_secret_encrypted FROM public.tenant_call_lines
      WHERE is_active = true AND webhook_secret_encrypted IS NOT NULL`
  );
  return rows;
}

/** agentSid is only unique within a line: prefer that line, then the company. */
async function findConnectionByAgentSid(tenantId, agentSid, lineId = null) {
  const { rows } = await masterDb.query(
    `SELECT ${AGENT_COLUMNS}, extension_number FROM public.tenant_call_agents
      WHERE tenant_id = $1 AND agent_sid = $2
      ORDER BY (line_id = $3) DESC NULLS LAST, connected_at DESC LIMIT 1`,
    [tenantId, String(agentSid), lineId]
  );
  return rows[0] || null;
}

/** A user's connection for call-back routing: same line first, then any. */
async function findRoutableConnection(tenantId, userId, lineId = null) {
  const { rows } = await masterDb.query(
    `SELECT ${AGENT_COLUMNS}, extension_number FROM public.tenant_call_agents
      WHERE tenant_id = $1 AND user_id = $2
      ORDER BY (line_id = $3) DESC NULLS LAST, connected_at DESC LIMIT 1`,
    [tenantId, userId, lineId]
  );
  return rows[0] || null;
}

async function setAgentExtension(tenantId, userId, lineId, extension) {
  const { rowCount } = await masterDb.query(
    `UPDATE public.tenant_call_agents SET extension_number = $4, updated_at = NOW()
      WHERE tenant_id = $1 AND user_id = $2 AND line_id = $3`,
    [tenantId, userId, lineId, extension || null]
  );
  return rowCount > 0;
}

/** Extension numbers of the user's connections, by line. */
async function findUserExtensions(tenantId, userId) {
  const { rows } = await masterDb.query(
    'SELECT line_id, extension_number FROM public.tenant_call_agents WHERE tenant_id = $1 AND user_id = $2',
    [tenantId, userId]
  );
  return new Map(rows.map((row) => [row.line_id, row.extension_number]));
}

// ── Auto dialer settings ─────────────────────────────────────────────────────

async function saveDialerSettings(tenantId, s) {
  const { rows } = await masterDb.query(
    `UPDATE public.tenant_call_configs SET
       lead_drip_token_encrypted = COALESCE($2, lead_drip_token_encrypted),
       backoffice_url = COALESCE($3, backoffice_url),
       import_template_number = $4,
       schedule_template_number = $5,
       lead_drip_country = $6,
       lead_drip_columns = COALESCE($7, lead_drip_columns),
       updated_at = NOW()
     WHERE tenant_id = $1
     RETURNING tenant_id`,
    [tenantId, s.tokenEncrypted || null, s.backofficeUrl || null, s.importTemplate || null,
      s.scheduleTemplate || null, s.country || null, s.columns || null]
  );
  return rows[0] || null;
}

async function findDialerSettings(tenantId) {
  const { rows } = await masterDb.query(
    `SELECT lead_drip_token_encrypted, backoffice_url, import_template_number, schedule_template_number,
            lead_drip_country, lead_drip_columns
       FROM public.tenant_call_configs WHERE tenant_id = $1`,
    [tenantId]
  );
  return rows[0] || null;
}

// ── Recording download queue ─────────────────────────────────────────────────

async function queueRecording(tenantId, callId, url) {
  await masterDb.query(
    `INSERT INTO public.call_recording_jobs (tenant_id, call_id, url)
     VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, call_id) DO UPDATE SET
       url = EXCLUDED.url, status = 'PENDING', attempts = 0, next_attempt_at = NOW(), last_error = NULL`,
    [tenantId, callId, url]
  );
}

/** Claims due jobs; jobs stuck in WORKING after their lock expires are retried. */
async function claimRecordingJobs(limit = 5) {
  const { rows } = await masterDb.query(
    `WITH due AS (
       SELECT job_id FROM public.call_recording_jobs
        WHERE (status = 'PENDING' AND next_attempt_at <= NOW())
           OR (status = 'WORKING' AND locked_until < NOW())
        ORDER BY next_attempt_at LIMIT $1
        FOR UPDATE SKIP LOCKED
     )
     UPDATE public.call_recording_jobs j
        SET status = 'WORKING', attempts = j.attempts + 1, locked_until = NOW() + INTERVAL '5 minutes'
       FROM due WHERE j.job_id = due.job_id
     RETURNING j.job_id, j.tenant_id, j.call_id, j.url, j.attempts, j.max_attempts`,
    [limit]
  );
  return rows;
}

async function finishRecordingJob(jobId, { done, error, retryAt }) {
  await masterDb.query(
    `UPDATE public.call_recording_jobs SET
       status = CASE WHEN $2 THEN 'DONE' WHEN $4::timestamptz IS NOT NULL THEN 'PENDING' ELSE 'FAILED' END,
       last_error = $3,
       next_attempt_at = COALESCE($4::timestamptz, next_attempt_at),
       locked_until = NULL
     WHERE job_id = $1`,
    [jobId, Boolean(done), error || null, retryAt || null]
  );
}

// ── Company DB: access, leads, users, call history ───────────────────────────

/** The user's Activities -> Calls grants (User Management), e.g. { 'view', 'create' }. */
async function findUserCallActions(pool, userId) {
  const { rows } = await pool.query(
    `SELECT action_code FROM client_user_navigation_permissions
      WHERE user_id = $1 AND menu_key = 'activities' AND submenu_key = 'calls'`,
    [userId]
  );
  return new Set(rows.map((row) => row.action_code));
}

async function findLead(pool, leadId) {
  const { rows } = await pool.query('SELECT lead_id, name, phone, email FROM leads WHERE lead_id = $1', [leadId]);
  return rows[0] || null;
}

async function findUserNames(pool, userIds) {
  if (!userIds.length) return new Map();
  const { rows } = await pool.query('SELECT user_id, user_name, email FROM users WHERE user_id = ANY($1::uuid[])', [userIds]);
  return new Map(rows.map((row) => [row.user_id, row]));
}

const CALL_COLUMNS = `
  call_id, user_id, lead_id, phone_number, direction, provider, provider_call_sid, call_line_id,
  call_status, outcome, duration_seconds, started_at, answered_at, ended_at, end_reason, created_at
`;

async function insertCall(pool, call) {
  const { rows } = await pool.query(
    `INSERT INTO calls
       (user_id, created_by_user_id, lead_id, phone_number, direction, provider, provider_call_sid,
        call_line_id, call_status, end_reason, started_at, ended_at, answered_at, campaign_id)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), $10, $11, $12)
     RETURNING ${CALL_COLUMNS}`,
    [
      call.userId, call.leadId || null, call.phoneNumber || null, call.direction || 'outbound', call.provider,
      call.providerCallSid || null, call.lineId || null, call.status, call.endReason || null,
      call.ended ? new Date() : null, call.answered ? new Date() : null, call.campaignId || null,
    ]
  );
  return rows[0];
}

/** Fills in who called once the caller is known (incoming / auto dialer calls). */
async function setCallParty(pool, callId, { leadId, phoneNumber, providerCallSid, campaignId }) {
  const { rows } = await pool.query(
    `UPDATE calls SET
       lead_id = COALESCE(lead_id, $2),
       phone_number = COALESCE($3, phone_number),
       provider_call_sid = COALESCE(provider_call_sid, $4),
       campaign_id = COALESCE(campaign_id, $5)
     WHERE call_id = $1
     RETURNING ${CALL_COLUMNS}`,
    [callId, leadId || null, phoneNumber || null, providerCallSid || null, campaignId || null]
  );
  return rows[0] || null;
}

/** Matches on the last 10 digits, newest lead first. */
async function findLeadByPhone(pool, phone) {
  const last10 = String(phone || '').replace(/\D/g, '').slice(-10);
  if (last10.length !== 10) return null;
  const { rows } = await pool.query(
    `SELECT lead_id, name, phone, email, owner_user_id FROM leads
      WHERE RIGHT(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 10) = $1
      ORDER BY created_at DESC LIMIT 1`,
    [last10]
  );
  return rows[0] || null;
}

async function findCallByProviderSid(pool, providerCallSid) {
  const { rows } = await pool.query(
    `SELECT ${CALL_COLUMNS}, recording_url FROM calls
      WHERE provider = 'tcn' AND provider_call_sid = $1 ORDER BY created_at DESC LIMIT 1`,
    [String(providerCallSid)]
  );
  return rows[0] || null;
}

/** Final result pushed by TCN's webhook. */
async function applyCallResult(pool, callId, result) {
  const { rows } = await pool.query(
    `UPDATE calls SET
       call_status = $2,
       provider_status = $3,
       ended_at = COALESCE($4, ended_at, NOW()),
       duration_seconds = COALESCE($5, duration_seconds),
       recording_url = COALESCE($6, recording_url),
       lead_id = COALESCE(lead_id, $7),
       call_line_id = COALESCE(call_line_id, $8),
       outcome = COALESCE(outcome, $9)
     WHERE call_id = $1
     RETURNING ${CALL_COLUMNS}`,
    [callId, result.status, result.providerStatus || null, result.endedAt || null, result.durationSeconds ?? null,
      result.recordingUrl || null, result.leadId || null, result.lineId || null, result.outcome || null]
  );
  return rows[0] || null;
}

/** The agent who last called this lead through TCN (sticky call-back routing). */
async function findLastCallerForLead(pool, leadId) {
  const { rows } = await pool.query(
    `SELECT user_id, call_line_id, started_at FROM calls
      WHERE lead_id = $1 AND provider = 'tcn' AND user_id IS NOT NULL
      ORDER BY started_at DESC LIMIT 1`,
    [leadId]
  );
  return rows[0] || null;
}

async function setCallRecording(pool, callId, objectKey) {
  await pool.query('UPDATE calls SET recording_object_key = $2 WHERE call_id = $1', [callId, objectKey]);
}

async function findCallById(pool, callId) {
  const { rows } = await pool.query(
    `SELECT ${CALL_COLUMNS}, recording_url, recording_object_key FROM calls WHERE call_id = $1`,
    [callId]
  );
  return rows[0] || null;
}

async function countCallsToday(pool, userId) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM calls
      WHERE user_id = $1 AND provider = 'tcn' AND started_at >= date_trunc('day', NOW())`,
    [userId]
  );
  return rows[0].total;
}

// ── Company DB: transfers ────────────────────────────────────────────────────

async function insertTransfer(pool, t) {
  const { rows } = await pool.query(
    `INSERT INTO call_transfers (call_id, user_id, target_type, target_label, target_detail, session_sid, status, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [t.callId || null, t.userId, t.targetType, t.targetLabel, t.targetDetail || null, t.sessionSid, t.status || 'started', t.error || null]
  );
  return rows[0];
}

/** The caller's transfer still in progress (started in the last 15 minutes). */
async function findOpenTransfer(pool, userId) {
  const { rows } = await pool.query(
    `SELECT * FROM call_transfers
      WHERE user_id = $1 AND status = 'started' AND created_at > NOW() - INTERVAL '15 minutes'
      ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

async function closeTransfer(pool, transferId, { status, error, conferenced }) {
  const { rows } = await pool.query(
    `UPDATE call_transfers SET
       status = COALESCE($2::text, status),
       error = COALESCE($3::text, error),
       conferenced_at = CASE WHEN $4::boolean THEN NOW() ELSE conferenced_at END,
       ended_at = CASE WHEN $2::text IS NOT NULL AND $2::text <> 'started' THEN NOW() ELSE ended_at END,
       updated_at = NOW()
     WHERE transfer_id = $1 RETURNING *`,
    [transferId, status || null, error || null, Boolean(conferenced)]
  );
  return rows[0] || null;
}

// ── Company DB: auto dialer ──────────────────────────────────────────────────

async function findLeadsByIds(pool, leadIds) {
  const { rows } = await pool.query(
    'SELECT lead_id, name, phone FROM leads WHERE lead_id = ANY($1::uuid[])',
    [leadIds]
  );
  return rows;
}

async function insertCampaign(pool, { taskSid, name, createdBy, leads }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO call_campaigns (provider_task_sid, name, lead_count, created_by)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [taskSid, name, leads.length, createdBy]
    );
    for (const lead of leads) {
      await client.query(
        'INSERT INTO call_campaign_leads (campaign_id, lead_id, phone) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [rows[0].campaign_id, lead.lead_id, lead.phone]
      );
    }
    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Campaign a lead was pushed to in the last `hours` (links auto dialer calls back). */
async function findRecentCampaignForLead(pool, leadId, hours = 24) {
  const { rows } = await pool.query(
    `SELECT campaign_id FROM call_campaign_leads
      WHERE lead_id = $1 AND pushed_at > NOW() - make_interval(hours => $2::int)
      ORDER BY pushed_at DESC LIMIT 1`,
    [leadId, hours]
  );
  return rows[0]?.campaign_id || null;
}

async function findCall(pool, callId, userId) {
  const { rows } = await pool.query(
    `SELECT ${CALL_COLUMNS} FROM calls WHERE call_id = $1 AND user_id = $2 AND provider IS NOT NULL`,
    [callId, userId]
  );
  return rows[0] || null;
}

async function updateCall(pool, callId, fields) {
  const { rows } = await pool.query(
    `UPDATE calls SET
       call_status = COALESCE($2, call_status),
       answered_at = COALESCE($3, answered_at),
       ended_at = COALESCE($4, ended_at),
       duration_seconds = COALESCE($5, duration_seconds),
       outcome = COALESCE($6, outcome),
       end_reason = COALESCE($7, end_reason)
     WHERE call_id = $1
     RETURNING ${CALL_COLUMNS}`,
    [
      callId, fields.status ?? null, fields.answeredAt ?? null, fields.endedAt ?? null,
      fields.durationSeconds ?? null, fields.outcome ?? null, fields.endReason ?? null,
    ]
  );
  return rows[0] || null;
}

module.exports = {
  listTenants,
  findTenant,
  findEnabledFeatureCodes,
  findActiveTenantDomains,
  findConfig,
  upsertConfig,
  updateConfigStatus,
  removeConfig,
  listLines,
  findLine,
  createLine,
  updateLine,
  clearDefaultLine,
  removeLine,
  listAgentConnections,
  findAgentConnection,
  upsertAgentConnection,
  updateAgentTokens,
  setAgentHuntGroup,
  setAgentError,
  removeAgentConnection,
  saveOAuthState,
  consumeOAuthState,
  saveAgentSession,
  findAgentSession,
  removeAgentSession,
  listLinesWithWebhookSecret,
  findConnectionByAgentSid,
  findRoutableConnection,
  setAgentExtension,
  findUserExtensions,
  saveDialerSettings,
  findDialerSettings,
  queueRecording,
  claimRecordingJobs,
  finishRecordingJob,
  findUserCallActions,
  findLead,
  findUserNames,
  insertCall,
  setCallParty,
  findLeadByPhone,
  findCallByProviderSid,
  applyCallResult,
  findLastCallerForLead,
  setCallRecording,
  findCallById,
  countCallsToday,
  findCall,
  updateCall,
  insertTransfer,
  findOpenTransfer,
  closeTransfer,
  findLeadsByIds,
  insertCampaign,
  findRecentCampaignForLead,
};
