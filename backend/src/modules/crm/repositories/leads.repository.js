async function createLead(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO leads(
      name, email, phone, source, status, owner_user_id,
      contact_id, account_id, custom_fields, captured_at, lead_type_id
    )
    VALUES($1, $2, $3, $4, COALESCE($5, 'new'), $6, $7, $8, $9, now(), $10)
    RETURNING *, lead_id AS id
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    data.name,
    data.email || null,
    data.phone || null,
    data.source || null,
    data.status || null,
    owner,
    data.contactId || null,
    data.accountId || null,
    JSON.stringify(data.customFields || {}),
    data.leadTypeId || null
  ];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

async function updateLead(auth, id, data, visibleClause, visibleParams = [], { client } = {}) {
  const values = [
    id,
    data.name ?? null,
    data.email ?? null,
    data.phone ?? null,
    data.source ?? null,
    data.status ?? null,
    data.ownerUserId ?? null,
    data.leadTypeId ?? null,
    data.customFields ? JSON.stringify(data.customFields) : null
  ];

  const sql = `
    UPDATE leads
    SET name = COALESCE($2, name),
        email = COALESCE($3, email),
        phone = COALESCE($4, phone),
        source = COALESCE($5, source),
        status = COALESCE($6, status),
        owner_user_id = COALESCE($7, owner_user_id),
        lead_type_id = COALESCE($8, lead_type_id),
        custom_fields = COALESCE($9, custom_fields),
        updated_at = now()
    WHERE lead_id = $1 AND (${visibleClause})
    RETURNING *, lead_id AS id
  `;
  const allParams = [...values, ...visibleParams];
  const pool = client || auth.tenantPool;
  return pool.query(sql, allParams);
}

async function deleteLead(auth, id, visibleClause, visibleParams = [], { client } = {}) {
  const sql = `DELETE FROM leads WHERE lead_id = $1 AND (${visibleClause}) RETURNING lead_id AS id`;
  const params = [id, ...visibleParams];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

module.exports = {
  createLead,
  updateLead,
  deleteLead
};

