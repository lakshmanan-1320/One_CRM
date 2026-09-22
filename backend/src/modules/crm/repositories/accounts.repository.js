async function createAccount(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO accounts(
      company_name, industry, email, phone, website,
      owner_user_id, address, custom_fields
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *, account_id AS id
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    data.companyName,
    data.industry || null,
    data.email || null,
    data.phone || null,
    data.website || null,
    owner,
    JSON.stringify(data.address || {}),
    JSON.stringify(data.customFields || {})
  ];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

module.exports = {
  createAccount
};

