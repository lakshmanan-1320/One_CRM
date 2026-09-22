require('dotenv').config();
const { Pool } = require('pg');

async function inspect() {
  const pool = new Pool({
    connectionString: 'postgresql://postgres:ashmitha%40123@localhost:5432/tenant_eb99ddc1e22d'
  });
  const tables = await pool.query("SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema')");
  console.log('Tenant Tables:', tables.rows);

  const perms = await pool.query("SELECT * FROM permissions LIMIT 5");
  console.log('Sample permissions:', perms.rows);

  const rolePerms = await pool.query("SELECT * FROM role_permissions LIMIT 5");
  console.log('Sample role_permissions:', rolePerms.rows);

  await pool.end();
  process.exit(0);
}

inspect().catch(err => { console.error(err); process.exit(1); });
