const { tenantQuery } = require('../../../../config/db');

async function createAccount(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.accounts(
      tenant_id, company_name, industry, email, phone, website,
      owner_user_id, address, custom_fields
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING *
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    auth.tenantId,
    data.companyName,
    data.industry || null,
    data.email || null,
    data.phone || null,
    data.website || null,
    owner,
    JSON.stringify(data.address || {}),
    JSON.stringify(data.customFields || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  createAccount
};
