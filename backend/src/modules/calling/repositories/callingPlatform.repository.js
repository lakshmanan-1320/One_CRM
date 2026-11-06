/**
 * src/modules/calling/repositories/callingPlatform.repository.js
 *
 * Data access for Platform / Master DB calling entities:
 *   - Super Admin accounts and credentials
 *   - Caller lines & configurations
 *   - Agent softphone connections & OAuth 2.0 PKCE token persistence
 *   - Live agent WebRTC presence sessions
 *   - Inbound webhook routing & extensions
 *   - Recording queue jobs
 */

const masterDb = require('../../../infrastructure/masterDb');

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

// ── Company TCN accounts & legacy config ───────────────────────────────────

const ACCOUNT_COLUMNS = `
  account_id, tenant_id, name, client_id, client_secret_encrypted,
  fallback_refresh_token_encrypted, auth_url, token_url, api_base_url,
  sip_domain, audience, default_country_code, country_sid, redirect_uri,
  is_default, status, activated_at, activated_by, created_at, updated_at
`;

const CONFIG_COLUMNS = `
  tenant_id, provider_key, client_id, client_secret_encrypted, auth_url, token_url, api_base_url,
  sip_domain, audience, redirect_uri, default_country_code, country_sid, status, activated_at, activated_by,
  updated_by, created_at, updated_at
`;

async function listAccounts(tenantId) {
  const { rows } = await masterDb.query(
    `SELECT ${ACCOUNT_COLUMNS} FROM public.tenant_call_accounts
      WHERE tenant_id = $1
      ORDER BY is_default DESC, created_at ASC`,
    [tenantId]
  );
  return rows;
}

async function findAccount(tenantId, accountId) {
  const { rows } = await masterDb.query(
    `SELECT ${ACCOUNT_COLUMNS} FROM public.tenant_call_accounts
      WHERE tenant_id = $1 AND account_id = $2`,
    [tenantId, accountId]
  );
  return rows[0] || null;
}

async function findDefaultAccount(tenantId) {
  const { rows } = await masterDb.query(
    `SELECT ${ACCOUNT_COLUMNS} FROM public.tenant_call_accounts
      WHERE tenant_id = $1
      ORDER BY is_default DESC, created_at ASC
      LIMIT 1`,
    [tenantId]
  );
  return rows[0] || null;
}

async function createAccount(tenantId, account) {
  if (account.isDefault) {
    await masterDb.query('UPDATE public.tenant_call_accounts SET is_default = false WHERE tenant_id = $1', [tenantId]);
  }
  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_call_accounts
       (tenant_id, name, client_id, client_secret_encrypted, fallback_refresh_token_encrypted,
        auth_url, token_url, api_base_url, sip_domain, audience, default_country_code,
        country_sid, redirect_uri, is_default, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING ${ACCOUNT_COLUMNS}`,
    [
      tenantId,
      account.name || 'Default',
      account.clientId,
      account.clientSecretEncrypted,
      account.fallbackRefreshTokenEncrypted || null,
      account.authUrl || 'https://auth.tcn.com/authorize',
      account.tokenUrl || 'https://auth.tcn.com/oauth/token',
      account.apiBaseUrl || 'https://api.bom.tcn.com',
      account.sipDomain || 'sg-webphone.tcnp3.com',
      account.audience || 'https://api.bom.tcn.com/',
      account.defaultCountryCode || '91',
      account.countrySid || '10',
      account.redirectUri || null,
      Boolean(account.isDefault),
      account.status || 'active',
    ]
  );
  return rows[0];
}

async function updateAccount(tenantId, accountId, changes) {
  if (changes.isDefault) {
    await masterDb.query(
      'UPDATE public.tenant_call_accounts SET is_default = false WHERE tenant_id = $1 AND account_id != $2',
      [tenantId, accountId]
    );
  }
  const fields = [];
  const values = [tenantId, accountId];
  let idx = 3;

  if (changes.name !== undefined) { fields.push(`name = $${idx++}`); values.push(changes.name); }
  if (changes.clientId !== undefined) { fields.push(`client_id = $${idx++}`); values.push(changes.clientId); }
  if (changes.clientSecretEncrypted !== undefined) {
    fields.push(`client_secret_encrypted = $${idx++}`);
    values.push(changes.clientSecretEncrypted);
  }
  if (changes.fallbackRefreshTokenEncrypted !== undefined) {
    fields.push(`fallback_refresh_token_encrypted = $${idx++}`);
    values.push(changes.fallbackRefreshTokenEncrypted);
  }
  if (changes.authUrl !== undefined) { fields.push(`auth_url = $${idx++}`); values.push(changes.authUrl); }
  if (changes.tokenUrl !== undefined) { fields.push(`token_url = $${idx++}`); values.push(changes.tokenUrl); }
  if (changes.apiBaseUrl !== undefined) { fields.push(`api_base_url = $${idx++}`); values.push(changes.apiBaseUrl); }
  if (changes.sipDomain !== undefined) { fields.push(`sip_domain = $${idx++}`); values.push(changes.sipDomain); }
  if (changes.audience !== undefined) { fields.push(`audience = $${idx++}`); values.push(changes.audience); }
  if (changes.defaultCountryCode !== undefined) { fields.push(`default_country_code = $${idx++}`); values.push(changes.defaultCountryCode); }
  if (changes.countrySid !== undefined) { fields.push(`country_sid = $${idx++}`); values.push(changes.countrySid); }
  if (changes.redirectUri !== undefined) { fields.push(`redirect_uri = $${idx++}`); values.push(changes.redirectUri); }
  if (changes.isDefault !== undefined) { fields.push(`is_default = $${idx++}`); values.push(Boolean(changes.isDefault)); }
  if (changes.status !== undefined) { fields.push(`status = $${idx++}`); values.push(changes.status); }

  fields.push('updated_at = NOW()');
  const { rows } = await masterDb.query(
    `UPDATE public.tenant_call_accounts SET ${fields.join(', ')}
      WHERE tenant_id = $1 AND account_id = $2
      RETURNING ${ACCOUNT_COLUMNS}`,
    values
  );
  return rows[0] || null;
}

async function deleteAccount(tenantId, accountId) {
  await masterDb.query('DELETE FROM public.tenant_call_accounts WHERE tenant_id = $1 AND account_id = $2', [tenantId, accountId]);
}

async function setDefaultAccount(tenantId, accountId) {
  await masterDb.query(
    'UPDATE public.tenant_call_accounts SET is_default = (account_id = $2) WHERE tenant_id = $1',
    [tenantId, accountId]
  );
}

async function countAgentsByAccount(tenantId, accountId) {
  const { rows } = await masterDb.query(
    `SELECT COUNT(DISTINCT a.user_id) AS count
       FROM public.tenant_call_agents a
       JOIN public.tenant_call_lines l ON l.line_id = a.line_id
      WHERE a.tenant_id = $1 AND l.account_id = $2`,
    [tenantId, accountId]
  );
  return Number(rows[0]?.count || 0);
}

async function findConfig(tenantId) {
  const { rows: accountRows } = await masterDb.query(
    `SELECT ${ACCOUNT_COLUMNS} FROM public.tenant_call_accounts
      WHERE tenant_id = $1
      ORDER BY is_default DESC, created_at ASC
      LIMIT 1`,
    [tenantId]
  );
  if (accountRows[0]) {
    return {
      ...accountRows[0],
      provider_key: 'tcn',
    };
  }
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
  line_id, tenant_id, account_id, name, caller_id, client_sid, series, webhook_secret_encrypted,
  is_default, is_active, created_at, updated_at
`;

async function listLines(tenantId, { accountId = null, activeOnly = false } = {}) {
  const conditions = ['tenant_id = $1'];
  const params = [tenantId];
  let idx = 2;

  if (accountId) {
    conditions.push(`account_id = $${idx++}`);
    params.push(accountId);
  }
  if (activeOnly) {
    conditions.push('is_active = true');
  }

  const { rows } = await masterDb.query(
    `SELECT ${LINE_COLUMNS} FROM public.tenant_call_lines
      WHERE ${conditions.join(' AND ')}
      ORDER BY is_default DESC, name ASC`,
    params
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
       (tenant_id, account_id, name, caller_id, client_sid, series, webhook_secret_encrypted, is_default, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${LINE_COLUMNS}`,
    [
      tenantId,
      line.accountId || null,
      line.name,
      line.callerId,
      line.clientSid,
      line.series || 'Standard',
      line.webhookSecretEncrypted || null,
      Boolean(line.isDefault),
      line.isActive !== false,
    ]
  );
  return rows[0];
}

async function updateLine(tenantId, lineId, changes) {
  const fields = [];
  const values = [tenantId, lineId];
  let idx = 3;

  if (changes.name !== undefined) { fields.push(`name = $${idx++}`); values.push(changes.name); }
  if (changes.callerId !== undefined) { fields.push(`caller_id = $${idx++}`); values.push(changes.callerId); }
  if (changes.clientSid !== undefined) { fields.push(`client_sid = $${idx++}`); values.push(changes.clientSid); }
  if (changes.series !== undefined) { fields.push(`series = $${idx++}`); values.push(changes.series); }
  if (changes.accountId !== undefined) { fields.push(`account_id = $${idx++}`); values.push(changes.accountId); }
  if (changes.webhookSecretEncrypted !== undefined) {
    fields.push(`webhook_secret_encrypted = $${idx++}`);
    values.push(changes.webhookSecretEncrypted);
  }
  if (changes.isDefault !== undefined) { fields.push(`is_default = $${idx++}`); values.push(Boolean(changes.isDefault)); }
  if (changes.isActive !== undefined) { fields.push(`is_active = $${idx++}`); values.push(Boolean(changes.isActive)); }

  fields.push('updated_at = NOW()');
  const { rows } = await masterDb.query(
    `UPDATE public.tenant_call_lines SET ${fields.join(', ')}
      WHERE tenant_id = $1 AND line_id = $2
      RETURNING ${LINE_COLUMNS}`,
    values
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

async function listActiveAgentSessions(tenantId) {
  const { rows } = await masterDb.query(
    'SELECT tenant_id, user_id, line_id, voice_session_sid, started_at FROM public.call_agent_sessions WHERE tenant_id = $1',
    [tenantId]
  );
  return rows;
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

/** Find line by client_sid, caller_id, line_id or fallback to default active line. */
async function findMatchingLine({ clientSid, callerId, lineId } = {}) {
  if (lineId) {
    const { rows } = await masterDb.query(
      `SELECT ${LINE_COLUMNS} FROM public.tenant_call_lines WHERE is_active = true AND line_id = $1 LIMIT 1`,
      [lineId]
    );
    if (rows[0]) return rows[0];
  }
  if (clientSid) {
    const { rows } = await masterDb.query(
      `SELECT ${LINE_COLUMNS} FROM public.tenant_call_lines WHERE is_active = true AND client_sid = $1 LIMIT 1`,
      [String(clientSid).trim()]
    );
    if (rows[0]) return rows[0];
  }
  if (callerId) {
    const digits = String(callerId).replace(/\D/g, '');
    if (digits.length >= 7) {
      const { rows } = await masterDb.query(
        `SELECT ${LINE_COLUMNS} FROM public.tenant_call_lines WHERE is_active = true AND regexp_replace(caller_id, '\\D', '', 'g') = $1 LIMIT 1`,
        [digits]
      );
      if (rows[0]) return rows[0];
    }
  }
  // Fallback to active default line or first active line
  const { rows } = await masterDb.query(
    `SELECT ${LINE_COLUMNS} FROM public.tenant_call_lines WHERE is_active = true ORDER BY is_default DESC, created_at ASC LIMIT 1`
  );
  return rows[0] || null;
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

/** Companies whose calling is set up (any status): where open calls may need closing. */
async function listCallingTenantIds() {
  const { rows } = await masterDb.query(
    `SELECT DISTINCT tenant_id FROM public.tenant_call_lines WHERE is_active = TRUE`
  );
  return rows.map((row) => row.tenant_id);
}

async function listUserAgentConnections(tenantId, userId) {
  const { rows } = await masterDb.query(
    `SELECT a.connection_id, a.user_id, a.agent_sid, a.hunt_group_sid, a.extension_number,
            a.softphone_username, a.connected_at, a.last_error,
            (a.refresh_token_encrypted IS NOT NULL) AS has_token,
            l.line_id, l.name AS line_name, l.caller_id, l.client_sid, l.series, l.is_default,
            acc.account_id, acc.name AS account_name
       FROM public.tenant_call_lines l
       JOIN public.tenant_call_accounts acc ON acc.account_id = l.account_id
       LEFT JOIN public.tenant_call_agents a ON a.line_id = l.line_id AND a.user_id = $2
      WHERE l.tenant_id = $1 AND l.is_active = true
      ORDER BY l.is_default DESC, l.created_at ASC`,
    [tenantId, userId]
  );
  return rows;
}

async function upsertAgentSoftphoneConfig(tenantId, { userId, lineId, softphoneUsername, agentSid, huntGroupSid, extensionNumber }) {
  const cleanUsername = softphoneUsername && softphoneUsername.trim() ? softphoneUsername.trim() : null;
  const cleanAgentSid = agentSid && String(agentSid).trim() ? String(agentSid).trim() : null;
  const cleanHuntGroupSid = huntGroupSid && String(huntGroupSid).trim() ? String(huntGroupSid).trim() : null;
  const cleanExtension = extensionNumber && String(extensionNumber).trim() ? String(extensionNumber).trim() : null;

  const { rows } = await masterDb.query(
    `INSERT INTO public.tenant_call_agents
       (tenant_id, user_id, line_id, softphone_username, agent_sid, hunt_group_sid, extension_number, connected_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $5::text IS NOT NULL THEN NOW() ELSE NULL END, NOW())
     ON CONFLICT (user_id, line_id) DO UPDATE SET
       softphone_username = EXCLUDED.softphone_username,
       agent_sid = CASE WHEN tenant_call_agents.refresh_token_encrypted IS NOT NULL THEN tenant_call_agents.agent_sid
                        ELSE COALESCE(EXCLUDED.agent_sid, tenant_call_agents.agent_sid) END,
       hunt_group_sid = CASE WHEN tenant_call_agents.refresh_token_encrypted IS NOT NULL THEN tenant_call_agents.hunt_group_sid
                             ELSE COALESCE(EXCLUDED.hunt_group_sid, tenant_call_agents.hunt_group_sid) END,
       extension_number = COALESCE(EXCLUDED.extension_number, tenant_call_agents.extension_number),
       connected_at = CASE WHEN EXCLUDED.agent_sid IS NOT NULL THEN COALESCE(tenant_call_agents.connected_at, NOW()) ELSE tenant_call_agents.connected_at END,
       updated_at = NOW()
     RETURNING *`,
    [tenantId, userId, lineId, cleanUsername, cleanAgentSid, cleanHuntGroupSid, cleanExtension]
  );
  return rows[0];
}

module.exports = {
  listTenants,
  findTenant,
  findEnabledFeatureCodes,
  findActiveTenantDomains,
  listAccounts,
  findAccount,
  findDefaultAccount,
  createAccount,
  updateAccount,
  deleteAccount,
  setDefaultAccount,
  countAgentsByAccount,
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
  listActiveAgentSessions,
  removeAgentSession,
  listLinesWithWebhookSecret,
  findMatchingLine,
  findConnectionByAgentSid,
  findRoutableConnection,
  setAgentExtension,
  findUserExtensions,
  saveDialerSettings,
  findDialerSettings,
  queueRecording,
  claimRecordingJobs,
  finishRecordingJob,
  listCallingTenantIds,
  listUserAgentConnections,
  upsertAgentSoftphoneConfig,
};

