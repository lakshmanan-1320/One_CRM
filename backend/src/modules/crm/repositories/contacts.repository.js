async function createContact(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO contacts(
      name, email, phone, mobile, owner_user_id, account_id, custom_fields
    )
    VALUES($1, $2, $3, $4, $5, $6, $7)
    RETURNING *, contact_id AS id
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    data.name,
    data.email || null,
    data.phone || null,
    data.mobile || null,
    owner,
    data.accountId || null,
    JSON.stringify(data.customFields || {})
  ];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

module.exports = {
  createContact
};

