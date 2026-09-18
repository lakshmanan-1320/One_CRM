const { tenantQuery } = require('../config/db');
async function audit(req, action, module, entityType, entityId, metadata = {}) {
  if (req.auth.type !== 'tenant') return;
  await tenantQuery(req.auth, `INSERT INTO crm.audit_logs(tenant_id,user_id,action,module,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5,$6,$7)`, [req.auth.tenantId, req.auth.userId, action, module, entityType, entityId, JSON.stringify(metadata)]);
}
module.exports = { audit };
