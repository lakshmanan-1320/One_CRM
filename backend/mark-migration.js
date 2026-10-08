require('dotenv').config();
const { Client } = require('pg');

const client = new Client({
  connectionString: process.env.MASTER_DATABASE_URL
});

async function run() {
  try {
    await client.connect();

    await client.query(
      "INSERT INTO schema_migrations (migration_name) VALUES ($1) ON CONFLICT (migration_name) DO NOTHING",
      ['006_master_platform_user_role']
    );

    console.log('STEP 4 SUCCESS - Migration marked as applied');
  } catch (err) {
    console.error('STEP 4 FAILED:', err.message);
  } finally {
    await client.end();
  }
}

run();
