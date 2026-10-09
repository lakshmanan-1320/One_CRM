require('dotenv').config();

const masterDb = require('./src/infrastructure/masterDb');

async function createTable() {
  try {
    await masterDb.query(`
      CREATE TABLE IF NOT EXISTS platform_audit_logs (
        platform_audit_log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

        platform_user_id UUID
          REFERENCES platform_users(platform_user_id)
          ON DELETE SET NULL,

        action VARCHAR(100) NOT NULL,
        module VARCHAR(100) NOT NULL,

        entity_type VARCHAR(100),
        entity_id UUID,

        old_data JSONB,
        new_data JSONB,

        ip_address INET,
        user_agent TEXT,

        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_created_at
        ON platform_audit_logs(created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_platform_user
        ON platform_audit_logs(platform_user_id);

      CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_module
        ON platform_audit_logs(module);

      CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_action
        ON platform_audit_logs(action);
    `);

    console.log('platform_audit_logs table created successfully.');

    const result = await masterDb.query(`
      SELECT COUNT(*) AS count
      FROM platform_audit_logs;
    `);

    console.log('Current audit log count:', result.rows[0].count);

    await masterDb.shutdown();
    process.exit(0);
  } catch (error) {
    console.error('Failed to create platform_audit_logs:');
    console.error(error.message);

    await masterDb.shutdown().catch(() => {});
    process.exit(1);
  }
}

createTable();