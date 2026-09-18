const { tenantQuery } = require('../../../../config/db');

async function createTask(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.tasks(
      tenant_id, assigned_to, created_by, entity_type, entity_id,
      title, description, priority, due_at
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, COALESCE($8, 'medium'), $9)
    RETURNING *
  `;
  const assigned = data.assignedTo || auth.userId;
  const params = [
    auth.tenantId,
    assigned,
    auth.userId,
    data.entityType || null,
    data.entityId || null,
    data.title,
    data.description || null,
    data.priority || null,
    data.dueAt || null
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  createTask
};
