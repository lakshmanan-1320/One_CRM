const { Pool } = require('pg');
require('dotenv').config({ path: './Unified-CRM/backend/.env' });

const pool = new Pool({
  host: process.env.TENANT_DB_HOST || 'localhost',
  port: Number(process.env.TENANT_DB_PORT) || 5432,
  user: process.env.TENANT_DB_DEFAULT_USER || 'postgres',
  password: process.env.TENANT_DB_DEFAULT_PASS || 'ashmitha@123',
  database: 'Unified_CRM',
});

async function main() {
  const res = await pool.query('SELECT * FROM tenant_call_configs');
  console.log('Configs:', res.rows);
  await pool.end();
}

main().catch(err => { console.error(err); process.exit(1); });
