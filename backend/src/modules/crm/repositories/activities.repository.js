const { tenantQuery } = require('../../../../config/db');

async function createActivity(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.activities(
      tenant_id, owner_user_id, entity_type, entity_id, activity_type,
      subject, description, activity_at, metadata
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, COALESCE($8, now()), $9)
    RETURNING *
  `;
  const params = [
    auth.tenantId,
    auth.userId,
    data.entityType,
    data.entityId,
    data.activityType,
    data.subject || null,
    data.description || null,
    data.activityAt || null,
    JSON.stringify(data.metadata || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  createActivity
};
