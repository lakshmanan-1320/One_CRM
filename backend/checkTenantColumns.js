require('dotenv').config();

const masterDb = require('./src/infrastructure/masterDb');

async function main() {
  const result = await masterDb.query(`
    SELECT
      tenant_id,
      domain,
      is_primary
    FROM tenant_domains
    ORDER BY created_at DESC
  `);

  console.log(result.rows);

  await masterDb.pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});