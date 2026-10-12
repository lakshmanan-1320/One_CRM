async function createCall(auth, data, { client } = {}) {
  const pool = client || auth.tenantPool;
  return pool.query(
    `INSERT INTO calls (
       user_id, created_by_user_id, contact_id, lead_id, phone_number, entity_type, entity_id, direction,
       duration_seconds, outcome, notes, started_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'outbound', $8, $9, $10, $11)
     RETURNING *, call_id AS id`,
    [data.loggedByUserId || auth.userId, auth.userId, data.contactId || null, data.leadId || null,
      data.phoneNumber || null, data.entityType || null, data.entityId || null, data.durationSeconds, data.outcome,
      data.notes || null, data.startedAt]
  );
}

async function updateCall(auth, id, data, visibleClause, visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  return pool.query(
    `UPDATE calls SET
       contact_id = CASE WHEN $3 THEN $2 ELSE contact_id END,
       lead_id = CASE WHEN $5 THEN $4 ELSE lead_id END,
       phone_number = CASE WHEN $7 THEN $6 ELSE phone_number END,
       entity_type = CASE WHEN $9 THEN $8 ELSE entity_type END,
       entity_id = CASE WHEN $11 THEN $10 ELSE entity_id END,
       started_at = $12,
       outcome = $13,
       duration_seconds = $14,
       notes = COALESCE($15, notes),
       user_id = $16
     WHERE call_id = $1 AND (${visibleClause})
     RETURNING *, call_id AS id`,
    [id, data.contactId || null, data.contactId !== undefined,
      data.leadId || null, data.leadId !== undefined,
      data.phoneNumber || null, data.phoneNumber !== undefined,
      data.entityType || null, data.entityType !== undefined,
      data.entityId || null, data.entityId !== undefined,
      data.startedAt, data.outcome, data.durationSeconds, data.notes || null,
      data.loggedByUserId || auth.userId, ...visibleParams]
  );
}

async function deleteCall(auth, id, visibleClause, visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  return pool.query(
    `DELETE FROM calls WHERE call_id = $1 AND (${visibleClause}) RETURNING call_id AS id`,
    [id, ...visibleParams]
  );
}

async function setCallActive(auth, id, isActive, visibleClause, visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  return pool.query(
    `UPDATE calls SET is_active = $2
     WHERE call_id = $1 AND (${visibleClause})
     RETURNING *, call_id AS id`,
    [id, isActive, ...visibleParams]
  );
}

module.exports = { createCall, updateCall, deleteCall, setCallActive };
