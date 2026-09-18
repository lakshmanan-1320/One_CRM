const { tenantQuery } = require('../../../../config/db');

async function createDeal(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.deals(
      tenant_id, name, amount, probability, expected_close_date,
      owner_user_id, account_id, contact_id, pipeline_id, stage_id, custom_fields
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    RETURNING *
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    auth.tenantId,
    data.name,
    data.amount || 0,
    data.probability ?? null,
    data.expectedCloseDate || null,
    owner,
    data.accountId || null,
    data.contactId || null,
    data.pipelineId || null,
    data.stageId || null,
    JSON.stringify(data.customFields || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

module.exports = {
  createDeal
};
