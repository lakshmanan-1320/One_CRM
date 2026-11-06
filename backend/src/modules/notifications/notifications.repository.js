/**
 * backend/src/modules/notifications/notifications.repository.js
 *
 * Database access layer for in-app platform notifications.
 * Persists and queries notifications in Master Database (platform_notifications).
 * Supports both standalone queries and queries within an active client transaction.
 */

const masterDb = require('../../infrastructure/masterDb');

/**
 * Creates a single notification record in the database.
 *
 * @param {import('pg').PoolClient|object} db - Active transaction client or masterDb singleton
 * @param {object} data - Notification fields
 * @returns {Promise<object>} Created notification record
 */
async function createNotification(db, data) {
  const {
    recipient_type,
    recipient_id,
    tenant_id = null,
    ticket_id = null,
    ticket_number = null,
    module = 'tickets',
    action_url = null,
    entity_type = null,
    entity_id = null,
    notification_type,
    title,
    message,
    metadata = {},
  } = data;

  const query = `
    INSERT INTO platform_notifications (
      recipient_type,
      recipient_id,
      tenant_id,
      ticket_id,
      ticket_number,
      module,
      action_url,
      entity_type,
      entity_id,
      notification_type,
      title,
      message,
      metadata
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    RETURNING *
  `;

  const values = [
    recipient_type,
    recipient_id,
    tenant_id,
    ticket_id,
    ticket_number,
    module,
    action_url,
    entity_type,
    entity_id,
    notification_type,
    title,
    message,
    JSON.stringify(metadata),
  ];

  const res = await db.query(query, values);
  return res.rows[0];
}

/**
 * Creates multiple notifications in a batch (e.g. for notifying multiple Super Admins).
 *
 * @param {import('pg').PoolClient|object} db
 * @param {Array<object>} items
 * @returns {Promise<Array<object>>}
 */
async function createBatchNotifications(db, items) {
  if (!items || items.length === 0) return [];
  const results = [];
  for (const item of items) {
    const created = await createNotification(db, item);
    results.push(created);
  }
  return results;
}

/**
 * Retrieves paginated notifications for an authenticated user with strict isolation.
 *
 * @param {string} recipientType - 'platform_user' or 'tenant_user'
 * @param {string} recipientId - User UUID
 * @param {string|null} tenantId - Tenant UUID (required for tenant_user)
 * @param {object} options - Pagination and filter options
 * @returns {Promise<{ notifications: Array<object>, total: number, unreadCount: number }>}
 */
async function findUserNotifications(recipientType, recipientId, tenantId = null, options = {}) {
  const { limit = 20, offset = 0, unread_only = false, module } = options;

  const conditions = ['recipient_type = $1', 'recipient_id = $2'];
  const values = [recipientType, recipientId];
  let pIdx = 3;

  if (recipientType === 'tenant_user') {
    conditions.push(`tenant_id = $${pIdx++}`);
    values.push(tenantId);
  } else {
    conditions.push('tenant_id IS NULL');
  }

  if (unread_only) {
    conditions.push('is_read = false');
  }

  if (module) {
    conditions.push(`module = $${pIdx++}`);
    values.push(module);
  }

  const whereClause = conditions.join(' AND ');

  const listQuery = `
    SELECT
      notification_id,
      recipient_type,
      recipient_id,
      tenant_id,
      ticket_id,
      ticket_number,
      module,
      action_url,
      entity_type,
      entity_id,
      notification_type,
      title,
      message,
      metadata,
      is_read,
      read_at,
      created_at
    FROM platform_notifications
    WHERE ${whereClause}
    ORDER BY created_at DESC
    LIMIT $${pIdx++} OFFSET $${pIdx++}
  `;

  const countQuery = `
    SELECT
      COUNT(*)::int AS total,
      COUNT(CASE WHEN is_read = false THEN 1 END)::int AS unread_count
    FROM platform_notifications
    WHERE recipient_type = $1 AND recipient_id = $2
      ${recipientType === 'tenant_user' ? 'AND tenant_id = $3' : 'AND tenant_id IS NULL'}
  `;

  const countValues = recipientType === 'tenant_user'
    ? [recipientType, recipientId, tenantId]
    : [recipientType, recipientId];

  const [listRes, countRes] = await Promise.all([
    masterDb.query(listQuery, [...values, limit, offset]),
    masterDb.query(countQuery, countValues),
  ]);

  return {
    notifications: listRes.rows,
    total: countRes.rows[0]?.total || 0,
    unreadCount: countRes.rows[0]?.unread_count || 0,
  };
}

/**
 * Counts unread notifications for a user.
 */
async function countUnreadNotifications(recipientType, recipientId, tenantId = null) {
  let query;
  let values;

  if (recipientType === 'tenant_user') {
    query = `
      SELECT COUNT(*)::int AS unread_count
      FROM platform_notifications
      WHERE recipient_type = $1
        AND recipient_id = $2
        AND tenant_id = $3
        AND is_read = false
    `;
    values = [recipientType, recipientId, tenantId];
  } else {
    query = `
      SELECT COUNT(*)::int AS unread_count
      FROM platform_notifications
      WHERE recipient_type = $1
        AND recipient_id = $2
        AND tenant_id IS NULL
        AND is_read = false
    `;
    values = [recipientType, recipientId];
  }

  const res = await masterDb.query(query, values);
  return res.rows[0]?.unread_count || 0;
}

/**
 * Marks a single notification as read with ownership verification.
 */
async function markAsRead(recipientType, recipientId, tenantId = null, notificationId) {
  let query;
  let values;

  if (recipientType === 'tenant_user') {
    query = `
      UPDATE platform_notifications
      SET is_read = true, read_at = NOW()
      WHERE notification_id = $1
        AND recipient_type = $2
        AND recipient_id = $3
        AND tenant_id = $4
        AND is_read = false
      RETURNING *
    `;
    values = [notificationId, recipientType, recipientId, tenantId];
  } else {
    query = `
      UPDATE platform_notifications
      SET is_read = true, read_at = NOW()
      WHERE notification_id = $1
        AND recipient_type = $2
        AND recipient_id = $3
        AND tenant_id IS NULL
        AND is_read = false
      RETURNING *
    `;
    values = [notificationId, recipientType, recipientId];
  }

  const res = await masterDb.query(query, values);
  return res.rows[0] || null;
}

/**
 * Marks all unread notifications as read for an authenticated user.
 */
async function markAllAsRead(recipientType, recipientId, tenantId = null) {
  let query;
  let values;

  if (recipientType === 'tenant_user') {
    query = `
      UPDATE platform_notifications
      SET is_read = true, read_at = NOW()
      WHERE recipient_type = $1
        AND recipient_id = $2
        AND tenant_id = $3
        AND is_read = false
      RETURNING notification_id
    `;
    values = [recipientType, recipientId, tenantId];
  } else {
    query = `
      UPDATE platform_notifications
      SET is_read = true, read_at = NOW()
      WHERE recipient_type = $1
        AND recipient_id = $2
        AND tenant_id IS NULL
        AND is_read = false
      RETURNING notification_id
    `;
    values = [recipientType, recipientId];
  }

  const res = await masterDb.query(query, values);
  return res.rowCount || 0;
}

/**
 * Finds all active Super Admin platform user IDs.
 */
async function findActiveSuperAdminIds() {
  const query = `
    SELECT platform_user_id
    FROM platform_users
    WHERE role = 'super_admin'
      AND platform_user_status = 'active'
  `;
  const res = await masterDb.query(query);
  return res.rows.map((r) => r.platform_user_id);
}

module.exports = {
  createNotification,
  createBatchNotifications,
  findUserNotifications,
  countUnreadNotifications,
  markAsRead,
  markAllAsRead,
  findActiveSuperAdminIds,
};
