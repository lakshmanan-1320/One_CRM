require('dotenv').config();

const {
  runCoreTenantMigrations,
} = require('./src/infrastructure/tenant/tenantMigrationRunner');

async function main() {
  const result = await runCoreTenantMigrations('tenant_3509875548d2');
  console.log(result);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});