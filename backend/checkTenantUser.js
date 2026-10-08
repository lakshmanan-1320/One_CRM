require('dotenv').config();

const { resolveByDomain } = require('./src/infrastructure/tenant/TenantResolver');
const {
  getTenantPool,
  gracefulShutdown,
} = require('./src/infrastructure/tenant/TenantConnectionManager');

async function main() {
  const tenant = await resolveByDomain('xyz001.yourcrm.com');
  const pool = getTenantPool(tenant.tenant_id, tenant);

  try {
    const result = await pool.query(`
      SELECT
        u.user_name,
        u.email,
        u.user_status,
        (u.password_hash IS NOT NULL) AS has_password,
        r.role_code
      FROM users u
      LEFT JOIN roles r ON r.role_id = u.role_id
      ORDER BY u.created_at ASC
    `);

    console.table(result.rows);
  } finally {
    await gracefulShutdown();
  }
}

main().catch(async (err) => {
  console.error(err.message);
  await gracefulShutdown();
  process.exitCode = 1;
});