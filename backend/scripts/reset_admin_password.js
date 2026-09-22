require('dotenv').config();
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

async function fix() {
  const pool = new Pool({
    connectionString: 'postgresql://postgres:ashmitha%40123@localhost:5432/tenant_eb99ddc1e22d'
  });
  const hash = await bcrypt.hash('ChangeMe123!', 12);
  await pool.query('UPDATE users SET password_hash = $1 WHERE email = $2', [hash, 'priya.kumar@brightpathlearning.com']);
  console.log('Successfully set password for priya.kumar@brightpathlearning.com to ChangeMe123!');
  await pool.end();
  process.exit(0);
}

fix().catch(err => { console.error(err); process.exit(1); });
