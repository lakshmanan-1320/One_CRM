require('dotenv').config();
const { Client } = require('pg');

const client = new Client({
  connectionString: process.env.MASTER_DATABASE_URL
});

async function run() {
  try {
    await client.connect();

    const result = await client.query(
      "UPDATE public.platform_users SET role = 'super_admin' WHERE role IS NULL"
    );

    console.log('STEP 2 SUCCESS - Updated:', result.rowCount);
  } catch (err) {
    console.error('STEP 2 FAILED:', err.message);
  } finally {
    await client.end();
  }
}

run();
