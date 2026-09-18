const { tenantQuery } = require('../../../../config/db');

async function createContact(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.contacts(
      tenant_id, name, email, phone, mobile, owner_user_id, account_id, custom_fields
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    auth.tenantId,
    data.name,
    data.email || null,
    data.phone || null,
    data.mobile || null,
    owner,
    data.accountId || null,
    JSON.stringify(data.customFields || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  createContact
};
