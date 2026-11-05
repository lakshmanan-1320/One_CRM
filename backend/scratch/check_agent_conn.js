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
  const agents = await pool.query('SELECT * FROM tenant_call_agents');
  console.log('Agents:', agents.rows);
  const sessions = await pool.query('SELECT * FROM call_agent_sessions');
  console.log('Sessions:', sessions.rows);
  await pool.end();
}

main().catch(err => { console.error(err); process.exit(1); });
