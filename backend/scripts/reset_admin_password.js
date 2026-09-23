require('dotenv').config();
const bcrypt = require('bcryptjs');
const { resolveByDomain } = require('../src/infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../src/infrastructure/tenant/TenantConnectionManager');

async function resetPass() {
  const meta = await resolveByDomain('brightpath.localhost');
  const pool = getTenantPool(meta.tenant_id, meta);
  const hash = await bcrypt.hash('Bright@123', 12);
  await pool.query(
    'UPDATE users SET password_hash = $1, user_status = \'active\' WHERE email = $2',
    [hash, 'priya.kumar@brightpathlearning.com']
  );
  console.log('Password reset successfully to Bright@123');
}

resetPass().catch(console.error).finally(() => process.exit());
