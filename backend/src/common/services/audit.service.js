const masterDb = require('../../infrastructure/masterDb');

async function audit(
  context,
  action,
  module,
  entityType,
  entityId,
  metadata = {}
) {
  const auth = context?.auth ? context.auth : context;

  if (!auth) return;

  try {
    /*
     * ==========================================
     * PLATFORM / SUPER ADMIN AUDIT
     * ==========================================
     */
    if (auth.type === 'platform') {
      await masterDb.query(
        `
        INSERT INTO platform_audit_logs (
          platform_user_id,
          action,
          module,
          entity_type,
          entity_id,
          new_data,
          ip_address,
          user_agent
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `,
        [
          auth.platformUserId,
          action,
          module,
          entityType,
          entityId,
          JSON.stringify(metadata || {}),
          context.ipAddress || null,
          context.userAgent || null
        ]
      );

      return;
    }

    /*
     * ==========================================
     * TENANT / CUSTOMER AUDIT
     * ==========================================
     */
    if (auth.type === 'tenant') {
      const pool = auth.tenantPool || context.tenantPool;

      if (!pool) return;

      await pool.query(
        `
        INSERT INTO audit_logs (
          user_id,
          action,
          module,
          entity_type,
          entity_id,
          new_data,
          ip_address,
          user_agent,
          request_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        `,
        [
          auth.userId,
          action,
          module,
          entityType,
          entityId,
          JSON.stringify(metadata || {}),
          context.ipAddress || null,
          context.userAgent || null,
          context.requestId || null
        ]
      );

      return;
    }
  } catch (err) {
    console.error(
      '[audit.service] Failed to write audit log:',
      err.message
    );
  }
}

module.exports = { audit };