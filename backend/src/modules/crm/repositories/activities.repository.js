async function createActivity(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO activities(
      owner_user_id, entity_type, entity_id, activity_type,
      subject, description, activity_at, metadata
    )
    VALUES($1, $2, $3, $4, $5, $6, COALESCE($7, now()), $8)
    RETURNING *, activity_id AS id
  `;
  const params = [
    auth.userId,
    data.entityType,
    data.entityId,
    data.activityType,
    data.subject || null,
    data.description || null,
    data.activityAt || null,
    JSON.stringify(data.metadata || {})
  ];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

module.exports = {
  createActivity
};

