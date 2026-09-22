async function audit(context, action, module, entityType, entityId, metadata = {}) {
  const auth = context?.auth ? context.auth : context;
  if (!auth || auth.type !== 'tenant') return;
  const pool = auth.tenantPool || context.tenantPool;
  if (!pool) return;

  try {
    await pool.query(
      `INSERT INTO audit_logs(user_id, action, module, entity_type, entity_id, new_data)
       VALUES($1, $2, $3, $4, $5, $6)`,
      [auth.userId, action, module, entityType, entityId, JSON.stringify(metadata || {})]
    );
  } catch (err) {
    console.error('[audit.service] Failed to write audit log:', err.message);
  }
}

module.exports = { audit };

