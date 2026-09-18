const { tenantQuery } = require('../../../../config/db');

async function createLead(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.leads(
      tenant_id, name, email, phone, source, status, owner_user_id,
      contact_id, account_id, custom_fields, captured_at
    )
    VALUES($1, $2, $3, $4, $5, COALESCE($6, 'new'), $7, $8, $9, $10, now())
    RETURNING *
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    auth.tenantId,
    data.name,
    data.email || null,
    data.phone || null,
    data.source || null,
    data.status || null,
    owner,
    data.contactId || null,
    data.accountId || null,
    JSON.stringify(data.customFields || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function updateLead(auth, id, data, visibleClause, visibleParams = [], { client } = {}) {
  const values = [
    auth.tenantId,
    id,
    data.name ?? null,
    data.email ?? null,
    data.phone ?? null,
    data.source ?? null,
    data.status ?? null,
    data.ownerUserId ?? null,
    data.customFields ? JSON.stringify(data.customFields) : null
  ];

  const sql = `
    UPDATE crm.leads
    SET name = COALESCE($3, name),
        email = COALESCE($4, email),
        phone = COALESCE($5, phone),
        source = COALESCE($6, source),
        status = COALESCE($7, status),
        owner_user_id = COALESCE($8, owner_user_id),
        custom_fields = COALESCE($9, custom_fields)
    WHERE tenant_id = $1 AND id = $2 AND (${visibleClause})
    RETURNING *
  `;
  const allParams = [...values, ...visibleParams];
  return client ? client.query(sql, allParams) : tenantQuery(auth, sql, allParams);
}

async function deleteLead(auth, id, visibleClause, visibleParams = [], { client } = {}) {
  const sql = `DELETE FROM crm.leads WHERE tenant_id = $1 AND id = $2 AND (${visibleClause}) RETURNING id`;
  const params = [auth.tenantId, id, ...visibleParams];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  createLead,
  updateLead,
  deleteLead
};
