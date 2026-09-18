const { tenantQuery } = require('../../../config/db');

async function audit(context, action, module, entityType, entityId, metadata = {}) {
  const auth = context?.auth ? context.auth : context;
  if (!auth || auth.type !== 'tenant') return;
  await tenantQuery(
    auth,
    `INSERT INTO crm.audit_logs(tenant_id,user_id,action,module,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [auth.tenantId, auth.userId, action, module, entityType, entityId, JSON.stringify(metadata || {})]
  );
}

module.exports = { audit };
