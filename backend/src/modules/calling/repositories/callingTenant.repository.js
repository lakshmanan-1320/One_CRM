/**
 * src/modules/calling/repositories/callingTenant.repository.js
 *
 * Data access for Tenant / Company DB calling entities:
 *   - Call history in shared activity `calls` table
 *   - Warm transfer & conference states in `call_transfers` table
 *   - Call timeline & hold timers in `call_events` table
 *   - Enterprise Call Logs data grid, multi-criteria filtering, and KPI aggregations
 */

const { CALL_STATUS_FILTERS } = require('../callOutcome');
const { listLines } = require('./callingPlatform.repository');

// ── Company DB: access, leads, users, call history ───────────────────────────

/** The user's Activities -> Calls grants (User Management), e.g. { 'view', 'create' }. */
async function findUserCallActions(pool, userId) {
  const { rows } = await pool.query(
    `SELECT action_code FROM client_user_navigation_permissions
      WHERE user_id = $1 AND (
        (menu_key = 'activities' AND submenu_key = 'calls')
        OR (menu_key = 'communication' AND submenu_key = 'call_logs')
      )`,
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
  call_status, outcome, duration_seconds, started_at, answered_at, ended_at, end_reason, created_at,
  ended_by, sip_code, hold_seconds, hold_started_at, provider_status
`;

async function insertCall(pool, call) {
  const { rows } = await pool.query(
    `INSERT INTO calls
       (user_id, created_by_user_id, lead_id, phone_number, direction, provider, provider_call_sid,
        call_line_id, call_status, end_reason, started_at, ended_at, answered_at, campaign_id,
        ended_by, last_activity_at)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), $10, $11, $12, $13, NOW())
     RETURNING ${CALL_COLUMNS}`,
    [
      call.userId, call.leadId || null, call.phoneNumber || null, call.direction || 'outbound', call.provider,
      call.providerCallSid || null, call.lineId || null, call.status, call.endReason || null,
      call.ended ? new Date() : null, call.answered ? new Date() : null, call.campaignId || null,
      call.endedBy || null,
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
       outcome = COALESCE(outcome, $9),
       end_reason = COALESCE($10, end_reason),
       ended_by = COALESCE(ended_by, $11),
       hold_started_at = NULL
     WHERE call_id = $1
     RETURNING ${CALL_COLUMNS}`,
    [callId, result.status, result.providerStatus || null, result.endedAt || null, result.durationSeconds ?? null,
      result.recordingUrl || null, result.leadId || null, result.lineId || null, result.outcome || null,
      result.endReason || null, result.endedBy || null]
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
    `INSERT INTO call_transfers (call_id, user_id, target_type, target_label, target_detail, target_user_id, session_sid, status, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [t.callId || null, t.userId, t.targetType, t.targetLabel, t.targetDetail || null, t.targetUserId || null, t.sessionSid, t.status || 'started', t.error || null]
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
       end_reason = COALESCE($7, end_reason),
       ended_by = COALESCE($8, ended_by),
       sip_code = COALESCE($9, sip_code),
       last_activity_at = NOW()
     WHERE call_id = $1
     RETURNING ${CALL_COLUMNS}`,
    [
      callId, fields.status ?? null, fields.answeredAt ?? null, fields.endedAt ?? null,
      fields.durationSeconds ?? null, fields.outcome ?? null, fields.endReason ?? null,
      fields.endedBy ?? null, fields.sipCode ?? null,
    ]
  );
  return rows[0] || null;
}

// ── Call timeline ────────────────────────────────────────────────────────────

/** One step of a call (dialing, answered, on_hold ...). Never fails the caller. */
async function addCallEvent(pool, callId, eventType, detail = {}, source = 'app') {
  if (!callId) return;
  await pool.query(
    `INSERT INTO call_events (call_id, event_type, source, detail) VALUES ($1, $2, $3, $4::jsonb)`,
    [callId, eventType, source, JSON.stringify(detail || {})]
  ).catch((err) => console.error('[calling] Could not save call event', { callId, eventType, error: err.message }));
}

async function listCallEvents(pool, callId) {
  const { rows } = await pool.query(
    `SELECT event_type, source, detail, occurred_at FROM call_events
      WHERE call_id = $1 ORDER BY occurred_at ASC, event_id ASC`,
    [callId]
  );
  return rows;
}

async function listCallTransfers(pool, callId) {
  const { rows } = await pool.query(
    `SELECT target_type, target_label, status, error, conferenced_at, ended_at, created_at
       FROM call_transfers WHERE call_id = $1 ORDER BY created_at ASC`,
    [callId]
  );
  return rows;
}

/** A call with who made it and which lead, for the details screen. */
async function findCallDetail(pool, callId) {
  const { rows } = await pool.query(
    `SELECT c.call_id, c.user_id, c.lead_id, c.phone_number, c.direction, c.provider, c.provider_call_sid,
            c.call_line_id, c.call_status, c.outcome, c.duration_seconds, c.started_at, c.answered_at, c.ended_at,
            c.end_reason, c.ended_by, c.sip_code, c.hold_seconds, c.provider_status,
            (c.recording_url IS NOT NULL OR c.recording_object_key IS NOT NULL) AS has_recording,
            l.name AS lead_name, u.user_name AS telecaller,
            (EXISTS (SELECT 1 FROM call_transfers ct WHERE ct.call_id = c.call_id AND ct.conferenced_at IS NOT NULL)) AS is_conferenced
       FROM calls c
       LEFT JOIN leads l ON l.lead_id = c.lead_id
       LEFT JOIN users u ON u.user_id = c.user_id
      WHERE c.call_id = $1`,
    [callId]
  );
  if (!rows[0]) return null;
  const row = rows[0];
  if (row.is_conferenced && row.end_reason && /^Transferred to /i.test(row.end_reason)) {
    row.end_reason = row.end_reason.replace(/^Transferred to /i, '3-Way Conference with ');
  }
  return row;
}

/** Hold starts: remember when (a second hold request keeps the first time). */
async function markHoldStarted(pool, callId) {
  await pool.query(
    `UPDATE calls SET hold_started_at = COALESCE(hold_started_at, NOW()), last_activity_at = NOW()
      WHERE call_id = $1`,
    [callId]
  );
}

/** Hold ends: add the time on hold to the call's total. */
async function markHoldEnded(pool, callId) {
  const { rows } = await pool.query(
    `UPDATE calls SET
       hold_seconds = COALESCE(hold_seconds, 0)
         + COALESCE(GREATEST(0, ROUND(EXTRACT(EPOCH FROM (NOW() - hold_started_at))))::int, 0),
       hold_started_at = NULL,
       last_activity_at = NOW()
     WHERE call_id = $1
     RETURNING hold_seconds`,
    [callId]
  );
  return rows[0]?.hold_seconds ?? 0;
}

/** The softphone is still alive: keep the user's open calls from being closed. */
async function touchOpenCalls(pool, userId) {
  await pool.query(
    `UPDATE calls SET last_activity_at = NOW()
      WHERE user_id = $1 AND provider = 'tcn' AND ended_at IS NULL`,
    [userId]
  );
}

/**
 * Closes calls nobody has reported on for `minutes` (e.g. the browser was
 * closed mid-call). TCN's result can still correct them later.
 */
async function closeStaleCalls(pool, { minutes, endReason }) {
  const { rows } = await pool.query(
    `UPDATE calls SET
       call_status = 'unknown',
       end_reason = $2,
       ended_by = 'system',
       ended_at = NOW(),
       hold_started_at = NULL,
       duration_seconds = CASE WHEN answered_at IS NOT NULL
         THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (COALESCE(last_activity_at, NOW()) - answered_at))))::int
         ELSE 0 END
     WHERE provider = 'tcn' AND ended_at IS NULL
       AND call_status IN ('initiated', 'ringing', 'answered')
       AND COALESCE(last_activity_at, started_at, created_at) < NOW() - make_interval(mins => $1::int)
     RETURNING call_id`,
    [minutes, endReason]
  );
  return rows;
}

async function listTenantUsers(pool) {
  const { rows } = await pool.query(
    `SELECT u.user_id, u.user_name, u.email, u.mobile, u.user_status, u.role_id,
            r.role_name, r.role_code
       FROM users u
       LEFT JOIN roles r ON r.role_id = u.role_id
      ORDER BY u.user_name ASC`
  );
  return rows;
}

async function findTenantUser(pool, userId) {
  const { rows } = await pool.query(
    `SELECT u.user_id, u.user_name, u.email, u.mobile, u.user_status, u.role_id,
            r.role_name, r.role_code
       FROM users u
       LEFT JOIN roles r ON r.role_id = u.role_id
      WHERE u.user_id = $1`,
    [userId]
  );
  return rows[0] || null;
}

// ── Call Logs Analytics & Detailed Grid ─────────────────────────────────────

function addCallRecordScope(conditions, params, filters) {
  if (filters.recordScope === 'all') return;
  if (!filters.scopeUserId) {
    conditions.push('FALSE');
    return;
  }
  params.push(filters.scopeUserId);
  const userParam = `$${params.length}`;
  const scope = ['own', 'direct_reports', 'team', 'role_tree'].includes(filters.recordScope)
    ? filters.recordScope
    : 'own';
  conditions.push(`c.user_id IN (SELECT visible.user_id FROM tenant_visible_user_ids(${userParam}, '${scope}') AS visible(user_id))`);
}

async function listCallLogs(pool, tenantId, filters = {}, pagination = { page: 1, limit: 15 }) {
  const conditions = [];
  const params = [];

  addCallRecordScope(conditions, params, filters);

  if (filters.scope === 'inbound') {
    params.push('inbound');
    conditions.push(`c.direction = $${params.length}`);
  } else if (filters.scope === 'outbound') {
    params.push('outbound');
    conditions.push(`c.direction = $${params.length}`);
  } else if (filters.scope === 'missed') {
    conditions.push(`(c.call_status IN ('missed', 'no_answer', 'no-answer', 'busy', 'canceled', 'rejected', 'failed', 'blocked', 'dropped') OR (c.call_status = 'completed' AND COALESCE(c.duration_seconds, 0) = 0))`);
  }

  if (filters.search && filters.search.trim()) {
    params.push(`%${filters.search.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(`(l.name ILIKE ${p} OR l.phone ILIKE ${p} OR c.phone_number ILIKE ${p} OR (l.custom_fields->>'lead_code') ILIKE ${p} OR CONCAT('IHCM-', LPAD(RIGHT(CAST(l.lead_id AS text), 5), 5, '0')) ILIKE ${p})`);
  }

  if (filters.fromDate) {
    params.push(filters.fromDate);
    conditions.push(`COALESCE(c.started_at, c.created_at) >= $${params.length}::timestamp`);
  }

  if (filters.toDate) {
    params.push(`${filters.toDate} 23:59:59.999`);
    conditions.push(`COALESCE(c.started_at, c.created_at) <= $${params.length}::timestamp`);
  }

  if (filters.managerId) {
    params.push(filters.managerId);
    conditions.push(`mgr.user_id = $${params.length}`);
  }

  if (filters.telecallerId) {
    params.push(filters.telecallerId);
    conditions.push(`u.user_id = $${params.length}`);
  }

  if (filters.status && filters.status.trim() && filters.status !== 'all') {
    params.push(filters.status.trim().toLowerCase());
    const p = `$${params.length}`;
    conditions.push(`(LOWER(c.call_status) = ${p} OR LOWER(c.outcome) = REPLACE(${p}, '_', ' '))`);
  }

  if (filters.campaignId) {
    params.push(filters.campaignId);
    conditions.push(`c.campaign_id::text = $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countQuery = `
    SELECT COUNT(*)::int AS total
    FROM calls c
    LEFT JOIN leads l ON l.lead_id = c.lead_id
    LEFT JOIN users u ON u.user_id = c.user_id
    LEFT JOIN users mgr ON mgr.user_id = u.reports_to_user_id
    ${whereClause}
  `;
  const countResult = await pool.query(countQuery, params);
  const total = countResult.rows[0]?.total || 0;

  const page = Math.max(1, parseInt(pagination.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(pagination.limit, 10) || 15));
  const offset = (page - 1) * limit;

  params.push(limit);
  const limitParam = `$${params.length}`;
  params.push(offset);
  const offsetParam = `$${params.length}`;

  const selectQuery = `
    SELECT 
      c.call_id AS id,
      c.started_at,
      c.created_at,
      c.answered_at,
      c.ended_at,
      c.duration_seconds,
      c.direction AS type,
      c.call_status AS status,
      c.outcome,
      c.end_reason,
      c.ended_by,
      c.sip_code,
      c.hold_seconds,
      c.provider_status,
      c.phone_number AS call_phone,
      c.recording_url,
      c.recording_object_key,
      c.call_line_id,
      c.campaign_id,
      c.metadata,
      l.lead_id,
      l.name AS lead_name,
      l.phone AS lead_phone,
      COALESCE(l.custom_fields->>'lead_code', l.custom_fields->>'code', CONCAT('IHCM-', LPAD(RIGHT(CAST(l.lead_id AS text), 5), 5, '0'))) AS lead_code,
      u.user_id AS telecaller_id,
      u.user_name AS telecaller,
      mgr.user_id AS manager_id,
      mgr.user_name AS manager,
      tr.target_type AS transfer_type,
      tr.target_label AS transfer_label,
      tr.status AS transfer_status,
      (tr.conferenced_at IS NOT NULL) AS transfer_conferenced
    FROM calls c
    LEFT JOIN leads l ON l.lead_id = c.lead_id
    LEFT JOIN users u ON u.user_id = c.user_id
    LEFT JOIN users mgr ON mgr.user_id = u.reports_to_user_id
    -- The call's latest transfer attempt (who it went to and how it ended).
    LEFT JOIN LATERAL (
      SELECT t.target_type, t.target_label, t.status, t.conferenced_at
        FROM call_transfers t
       WHERE t.call_id = c.call_id
       ORDER BY t.created_at DESC
       LIMIT 1
    ) tr ON true
    ${whereClause}
    ORDER BY COALESCE(c.started_at, c.created_at) DESC NULLS LAST
    LIMIT ${limitParam} OFFSET ${offsetParam}
  `;

  const { rows } = await pool.query(selectQuery, params);

  let lineMap = {};
  try {
    const lines = await listLines(tenantId);
    for (const line of lines) {
      lineMap[line.line_id] = line;
    }
  } catch (err) {
    // fallback
  }

  const calls = rows.map((row) => {
    const matchedLine = row.call_line_id ? lineMap[row.call_line_id] : null;
    const callerId = matchedLine?.caller_id || row.metadata?.caller_id || row.metadata?.callerId || '—';
    const { transfer_type, transfer_label, transfer_status, transfer_conferenced, ...rest } = row;
    const isConference = Boolean(transfer_conferenced);
    let endReason = row.end_reason;
    if (isConference && endReason && /^Transferred to /i.test(endReason)) {
      endReason = endReason.replace(/^Transferred to /i, '3-Way Conference with ');
    }
    return {
      ...rest,
      end_reason: endReason,
      caller_id: callerId,
      has_recording: Boolean(row.recording_url || row.recording_object_key),
      transfer: transfer_status ? {
        type: transfer_type,
        to: transfer_label,
        status: transfer_status,
        conferenced: isConference,
      } : null,
    };
  });

  return {
    calls,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      from: total === 0 ? 0 : offset + 1,
      to: Math.min(offset + limit, total),
    },
  };
}

async function getCallLogsKpi(pool, tenantId, filters = {}) {
  const conditions = [];
  const params = [];

  addCallRecordScope(conditions, params, filters);

  if (filters.search && filters.search.trim()) {
    params.push(`%${filters.search.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(`(l.name ILIKE ${p} OR l.phone ILIKE ${p} OR c.phone_number ILIKE ${p} OR (l.custom_fields->>'lead_code') ILIKE ${p} OR CONCAT('IHCM-', LPAD(RIGHT(CAST(l.lead_id AS text), 5), 5, '0')) ILIKE ${p})`);
  }
  if (filters.fromDate) {
    params.push(filters.fromDate);
    conditions.push(`COALESCE(c.started_at, c.created_at) >= $${params.length}::timestamp`);
  }
  if (filters.toDate) {
    params.push(`${filters.toDate} 23:59:59.999`);
    conditions.push(`COALESCE(c.started_at, c.created_at) <= $${params.length}::timestamp`);
  }
  if (filters.managerId) {
    params.push(filters.managerId);
    conditions.push(`mgr.user_id = $${params.length}`);
  }
  if (filters.telecallerId) {
    params.push(filters.telecallerId);
    conditions.push(`u.user_id = $${params.length}`);
  }
  if (filters.status && filters.status.trim() && filters.status !== 'all') {
    params.push(filters.status.trim().toLowerCase());
    const p = `$${params.length}`;
    conditions.push(`(LOWER(c.call_status) = ${p} OR LOWER(c.outcome) = REPLACE(${p}, '_', ' '))`);
  }
  if (filters.campaignId) {
    params.push(filters.campaignId);
    conditions.push(`c.campaign_id::text = $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const { rows } = await pool.query(
    `SELECT 
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE c.direction = 'inbound')::int AS inbound,
       COUNT(*) FILTER (WHERE c.direction = 'outbound')::int AS outbound,
       COUNT(*) FILTER (WHERE c.call_status IN ('missed', 'no_answer', 'no-answer', 'busy', 'canceled', 'rejected', 'failed', 'blocked', 'dropped') OR (c.call_status = 'completed' AND COALESCE(c.duration_seconds, 0) = 0))::int AS missed
     FROM calls c
     LEFT JOIN leads l ON l.lead_id = c.lead_id
     LEFT JOIN users u ON u.user_id = c.user_id
     LEFT JOIN users mgr ON mgr.user_id = u.reports_to_user_id
     ${whereClause}`,
    params
  );

  return rows[0] || { total: 0, inbound: 0, outbound: 0, missed: 0 };
}

async function getCallLogsFilterOptions(pool, tenantId, filters = {}) {
  const params = [];
  let userScope = '';
  if (filters.recordScope !== 'all') {
    if (!filters.scopeUserId) {
      userScope = 'AND FALSE';
    } else {
      params.push(filters.scopeUserId);
      const userParam = `$${params.length}`;
      const recordScope = ['own', 'direct_reports', 'team', 'role_tree'].includes(filters.recordScope)
        ? filters.recordScope
        : 'own';
      userScope = `AND u.user_id IN (SELECT visible.user_id FROM tenant_visible_user_ids(${userParam}, '${recordScope}') AS visible(user_id))`;
    }
  }
  const managersRes = await pool.query(`
    SELECT DISTINCT mgr.user_id, mgr.user_name AS name
    FROM users u
    JOIN users mgr ON mgr.user_id = u.reports_to_user_id
    WHERE mgr.user_id IS NOT NULL AND mgr.user_name IS NOT NULL ${userScope}
    ORDER BY mgr.user_name ASC
  `, params);

  const telecallersRes = await pool.query(`
    SELECT DISTINCT u.user_id, u.user_name AS name
    FROM users u
    WHERE u.user_id IS NOT NULL AND u.user_name IS NOT NULL ${userScope}
    ORDER BY u.user_name ASC
  `, params);

  let campaigns = [];
  try {
    const campaignsRes = await pool.query(`
      SELECT DISTINCT c.campaign_id, COALESCE(c.metadata->>'campaign_name', 'Campaign #' || c.campaign_id) AS name
      FROM calls c
      WHERE c.campaign_id IS NOT NULL
        AND c.user_id IN (SELECT visible.user_id FROM tenant_visible_user_ids($2::uuid,$1::text) AS visible(user_id))
      ORDER BY name ASC
    `, [filters.recordScope || 'own', filters.scopeUserId || null]);
    campaigns = campaignsRes.rows;
  } catch (err) {
    campaigns = [];
  }

  return {
    managers: managersRes.rows,
    telecallers: telecallersRes.rows,
    statuses: CALL_STATUS_FILTERS,
    campaigns,
  };
}

module.exports = {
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
  insertTransfer,
  findOpenTransfer,
  closeTransfer,
  findLeadsByIds,
  findCall,
  updateCall,
  addCallEvent,
  listCallEvents,
  listCallTransfers,
  findCallDetail,
  markHoldStarted,
  markHoldEnded,
  touchOpenCalls,
  closeStaleCalls,
  listTenantUsers,
  findTenantUser,
  listCallLogs,
  getCallLogsKpi,
  getCallLogsFilterOptions,
};

