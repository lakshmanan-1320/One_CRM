require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');

async function migrateMasterTenantsTable() {
  console.log('[Migration] Updating master tenants table schema...');
  try {
    await masterDb.query(`
      ALTER TABLE tenants
        ADD COLUMN IF NOT EXISTS company_email VARCHAR(255) DEFAULT '',
        ADD COLUMN IF NOT EXISTS company_phone VARCHAR(50) DEFAULT '',
        ADD COLUMN IF NOT EXISTS website VARCHAR(255),
        ADD COLUMN IF NOT EXISTS address TEXT,
        ADD COLUMN IF NOT EXISTS city VARCHAR(100),
        ADD COLUMN IF NOT EXISTS state VARCHAR(100),
        ADD COLUMN IF NOT EXISTS country VARCHAR(100) DEFAULT 'India',
        ADD COLUMN IF NOT EXISTS postal_code VARCHAR(30);
    `);
    console.log('[Migration] Successfully updated master tenants table schema with dedicated SQL columns!');
    process.exit(0);
  } catch (err) {
    console.error('[Migration] Failed to update tenants table schema:', err.message);
    process.exit(1);
  }
}

migrateMasterTenantsTable();
