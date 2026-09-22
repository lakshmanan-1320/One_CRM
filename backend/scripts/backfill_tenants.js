require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');

async function backfill() {
  try {
    const query = `
      UPDATE tenants
      SET
        company_email = COALESCE(NULLIF(company_email, ''), settings->>'company_email', ''),
        company_phone = COALESCE(NULLIF(company_phone, ''), settings->>'company_phone', ''),
        website = COALESCE(NULLIF(website, ''), settings->>'website', NULL),
        address = COALESCE(NULLIF(address, ''), settings->'address'->>'address', settings->>'address', NULL),
        city = COALESCE(NULLIF(city, ''), settings->'address'->>'city', settings->>'city', NULL),
        state = COALESCE(NULLIF(state, ''), settings->'address'->>'state', settings->>'state', NULL),
        postal_code = COALESCE(NULLIF(postal_code, ''), settings->'address'->>'postal_code', settings->>'postal_code', NULL),
        country = COALESCE(NULLIF(country, ''), settings->'address'->>'country', settings->>'country', 'India')
      WHERE settings IS NOT NULL
    `;
    const res = await masterDb.query(query);
    console.log('Backfill updated rows:', res.rowCount);

    const check = await masterDb.query(`
      SELECT tenant_name, company_email, company_phone, website, address, city, state, country, postal_code
      FROM tenants
    `);
    console.log('Updated tenants in DB:', JSON.stringify(check.rows, null, 2));
    process.exit(0);
  } catch (err) {
    console.error('Backfill failed:', err);
    process.exit(1);
  }
}

backfill();
