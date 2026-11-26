/**
 * src/modules/sms/smsMessage.repository.js
 *
 * Company (tenant) DB access for SMS. Every function takes the tenant pool.
 *   - SMS history in the shared `messages` table (channel = 'sms')
 *   - the user's Communication -> SMS access (client_user_navigation_permissions)
 *
 * Status flow: queued -> sent -> delivered | failed | rejected | unknown
 *              queued -> failed (could not be handed to the provider)
 */

const { SMS_MENU_KEY, SMS_SUBMENU_KEY } = require('./sms.utils');

const SELECT_MESSAGE = `
  SELECT m.message_id, m.user_id, m.lead_id, m.direction, m.sender, m.recipient, m.body,
         m.status, m.provider_key, m.provider_request_id, m.template_id, m.error_message,
         m.delivered_at, m.status_updated_at, m.sent_at, m.metadata,
         l.name AS lead_name, u.user_name AS sent_by_name
    FROM messages m
    LEFT JOIN leads l ON l.lead_id = m.lead_id
    LEFT JOIN users u ON u.user_id = m.user_id
`;

async function findLead(pool, leadId) {
  const { rows } = await pool.query(
    'SELECT lead_id, name, email, phone, source, status FROM leads WHERE lead_id = $1',
    [leadId]
  );
  return rows[0] || null;
}

async function findLeadsByIds(pool, leadIds) {
  if (!Array.isArray(leadIds) || leadIds.length === 0) return [];
  const { rows } = await pool.query(
    'SELECT lead_id, name, email, phone, source, status FROM leads WHERE lead_id = ANY($1)',
    [leadIds]
  );
  return rows;
}

async function findUserName(pool, userId) {
  const { rows } = await pool.query('SELECT user_name FROM users WHERE user_id = $1', [userId]);
  return rows[0]?.user_name || null;
}

async function insertQueued(pool, message) {
  const { rows } = await pool.query(
    `INSERT INTO messages
       (user_id, lead_id, channel, direction, sender, recipient, body, status,
        provider_key, template_id, metadata, status_updated_at)
     VALUES ($1, $2, 'sms', 'outbound', $3, $4, $5, 'queued', $6, $7, $8::jsonb, NOW())
     RETURNING message_id`,
    [
      message.userId || null,
      message.leadId || null,
      message.sender,
      message.recipient,
      message.body,
      message.providerKey,
      message.templateId || null,
      JSON.stringify(message.metadata || {}),
    ]
  );
  return findById(pool, rows[0].message_id);
}

async function findById(pool, messageId) {
  const { rows } = await pool.query(`${SELECT_MESSAGE} WHERE m.message_id = $1 AND m.channel = 'sms'`, [messageId]);
  return rows[0] || null;
}

async function markSent(pool, messageId, requestId) {
  await pool.query(
    `UPDATE messages SET status = 'sent', provider_request_id = $2, external_message_id = $2,
            error_message = NULL, sent_at = NOW(), status_updated_at = NOW()
      WHERE message_id = $1 AND channel = 'sms'`,
    [messageId, requestId]
  );
}

async function markFailed(pool, messageId, errorMessage) {
  await pool.query(
    `UPDATE messages SET status = 'failed', error_message = $2, status_updated_at = NOW()
      WHERE message_id = $1 AND channel = 'sms'`,
    [messageId, errorMessage]
  );
}

/** Sent messages still waiting for a delivery result. */
async function listAwaitingResult(pool, hours) {
  const { rows } = await pool.query(
    `SELECT message_id, user_id, recipient, provider_request_id FROM messages
      WHERE channel = 'sms' AND status = 'sent' AND provider_request_id IS NOT NULL
        AND sent_at > NOW() - make_interval(hours => $1::int)`,
    [hours]
  );
  return rows;
}

async function applyDeliveryResult(pool, messageId, { status, at, detail }) {
  await pool.query(
    `UPDATE messages SET status = $2::text,
            delivered_at = CASE WHEN $2::text = 'delivered' THEN COALESCE($3::timestamptz, NOW()) ELSE delivered_at END,
            error_message = CASE WHEN $2::text = 'delivered' THEN NULL ELSE $4::text END,
            status_updated_at = NOW()
      WHERE message_id = $1 AND channel = 'sms' AND status = 'sent'`,
    [messageId, status, at || null, detail || null]
  );
}

/** Results are only available for 3 days; older open messages become 'unknown'. */
async function markUnknownOlderThan(pool, hours) {
  const { rows } = await pool.query(
    `UPDATE messages SET status = 'unknown', status_updated_at = NOW()
      WHERE channel = 'sms' AND status = 'sent' AND sent_at <= NOW() - make_interval(hours => $1::int)
      RETURNING message_id, user_id`,
    [hours]
  );
  return rows;
}

async function list(pool, { leadId, status, search, page = 1, limit = 25, recordScope = 'own', scopeUserId }) {
  const params = [];
  const where = [`m.channel = 'sms'`];
  if (recordScope !== 'all') {
    if (!scopeUserId) {
      where.push('FALSE');
    } else {
      params.push(scopeUserId);
      const userParam = `$${params.length}`;
      const scope = ['own', 'direct_reports', 'team', 'role_tree'].includes(recordScope) ? recordScope : 'own';
      where.push(`m.user_id IN (SELECT visible.user_id FROM tenant_visible_user_ids(${userParam}, '${scope}') AS visible(user_id))`);
    }
  }
  if (leadId) { params.push(leadId); where.push(`m.lead_id = $${params.length}`); }
  if (status) { params.push(status); where.push(`m.status = $${params.length}`); }
  if (search) {
    params.push(`%${search}%`);
    where.push(`(l.name ILIKE $${params.length} OR m.recipient ILIKE $${params.length} OR m.body ILIKE $${params.length})`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM messages m LEFT JOIN leads l ON l.lead_id = m.lead_id ${whereSql}`,
    params
  );
  const offset = (page - 1) * limit;
  const { rows } = await pool.query(
    `${SELECT_MESSAGE} ${whereSql} ORDER BY m.sent_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { messages: rows, total: countResult.rows[0].total };
}

/** @returns {Promise<Set<string>>} the user's granted SMS actions, e.g. { 'view', 'create' } */
async function findUserSmsActions(pool, userId) {
  const { rows } = await pool.query(
    `SELECT action_code FROM client_user_navigation_permissions
      WHERE user_id = $1 AND menu_key = $2 AND submenu_key = $3`,
    [userId, SMS_MENU_KEY, SMS_SUBMENU_KEY]
  );
  return new Set(rows.map((row) => row.action_code));
}

module.exports = {
  findUserSmsActions,
  findLead,
  findLeadsByIds,
  findUserName,
  insertQueued,
  findById,
  markSent,
  markFailed,
  listAwaitingResult,
  applyDeliveryResult,
  markUnknownOlderThan,
  list,
};
