/**
 * backend/scripts/test_create_client_api.js
 *
 * Automated verification test suite for Client Admin Creation API:
 * POST /api/platform/clients
 */

require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const API_BASE = 'http://localhost:5000';
const MASTER_DB_URL = process.env.MASTER_DATABASE_URL;
const TENANT_DB_PASS = process.env.TENANT_DB_DEFAULT_PASS || '';

async function runTests() {
  console.log('===============================================================');
  console.log('   TEST SUITE: POST /api/platform/clients (Client Admin Creation)');
  console.log('===============================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  // ── Step 0: Obtain Super Admin token ────────────────────────────────────────
  console.log('--- Step 0: Super Admin Authentication ---');
  const loginRes = await fetch(`${API_BASE}/api/auth/platform/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crmplatform.com', password: 'ChangeMe123!' }),
  });
  const loginJson = await loginRes.json();
  assert(loginRes.status === 200 && loginJson.data?.accessToken, 'Super Admin login succeeded and returned accessToken');
  const superAdminToken = loginJson.data?.accessToken;

  // Cleanup any leftover test records before starting
  const masterPool = new Pool({ connectionString: MASTER_DB_URL });
  try {
    const { rows: oldTenants } = await masterPool.query(
      "SELECT t.tenant_id, td.database_name FROM tenants t LEFT JOIN tenant_databases td ON t.tenant_id = td.tenant_id WHERE t.company_code IN ('ABC001', 'ABC002', 'INV001')"
    );
    for (const t of oldTenants) {
      if (t.database_name) {
        const provPool = new Pool({ connectionString: process.env.PROVISIONING_DATABASE_URL, max: 1 });
        await provPool.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [t.database_name]
        ).catch(() => {});
        await provPool.query(`DROP DATABASE IF EXISTS "${t.database_name}"`).catch(() => {});
        await provPool.end();
      }
      await masterPool.query('DELETE FROM tenants WHERE tenant_id = $1', [t.tenant_id]);
    }
  } catch (err) {
    console.warn('Pre-cleanup error (ignored):', err.message);
  }

  // ── Test 1: Unauthorized Access (No Token) ──────────────────────────────────
  console.log('\n--- Test 1: Unauthorized Access Protection ---');
  const unauthRes = await fetch(`${API_BASE}/api/platform/clients`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ company_name: 'Test' }),
  });
  assert(unauthRes.status === 401, 'Request without token rejected with 401 Unauthorized');

  // ── Test 2: Validation Failures (400) ────────────────────────────────────────
  console.log('\n--- Test 2: Validation Error Handling ---');
  const badPayloadRes = await fetch(`${API_BASE}/api/platform/clients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      company_name: 'Incomplete Corp',
      // Missing company_code, industry, company_email, domain, admin_password, etc.
    }),
  });
  const badPayloadJson = await badPayloadRes.json();
  assert(badPayloadRes.status === 400, 'Incomplete payload rejected with 400 Bad Request');
  assert(badPayloadJson.error?.code === 'VALIDATION_ERROR', 'Returned VALIDATION_ERROR code');

  // ── Test 3: Successful Client Admin Creation (201 Created) ──────────────────
  console.log('\n--- Test 3: Successful Client Admin & Tenant Creation ---');
  const validPayload = {
    company_name: 'ABC Technologies Pvt Ltd',
    company_code: 'ABC001',
    industry: 'education',
    company_email: 'admin@abc.com',
    company_phone: '+919876543210',
    website: 'https://abc.com',

    country: 'India',
    state: 'Tamil Nadu',
    city: 'Chennai',
    address: 'Anna Nagar, Chennai',
    postal_code: '600040',
    timezone: 'Asia/Kolkata',
    currency: 'INR',

    domain: 'abc.yourcrm.com',

    admin_first_name: 'Ashmitha',
    admin_last_name: 'P',
    admin_email: 'ashmitha@abc.com',
    admin_phone: '+919876543210',
    admin_password: 'Temp@12345',
  };

  const createRes = await fetch(`${API_BASE}/api/platform/clients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify(validPayload),
  });
  const createJson = await createRes.json();

  assert(createRes.status === 201, `Client created with 201 Created status (got ${createRes.status})`);
  assert(createJson.success === true, 'Response has success = true');
  assert(createJson.data?.tenant_id, 'Response contains tenant_id');
  assert(createJson.data?.company_name === 'ABC Technologies Pvt Ltd', 'Response contains correct company_name');
  assert(createJson.data?.domain === 'abc.yourcrm.com', 'Response contains correct domain');
  assert(createJson.data?.tenant_status === 'ACTIVE', 'Response has tenant_status = ACTIVE');
  assert(createJson.data?.database_status === 'ACTIVE', 'Response has database_status = ACTIVE');
  assert(createJson.data?.admin?.user_id, 'Response contains admin.user_id');
  assert(createJson.data?.admin?.email === 'ashmitha@abc.com', 'Response contains admin.email');

  // Security assertion: NO passwords or database credentials in response
  assert(!createJson.data?.admin_password, 'Response does NOT leak admin_password');
  assert(!createJson.data?.password_hash, 'Response does NOT leak password_hash');
  assert(!createJson.data?.database_name, 'Response does NOT leak database_name');
  assert(!createJson.data?.connectionString, 'Response does NOT leak connectionString');

  const createdTenantId = createJson.data?.tenant_id;

  // ── Test 4: Duplicate Conflict Rejection (400) ──────────────────────────────
  console.log('\n--- Test 4: Duplicate Company Code Conflict ---');
  const dupCodeRes = await fetch(`${API_BASE}/api/platform/clients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      ...validPayload,
      domain: 'different.yourcrm.com', // Different domain, same company_code
    }),
  });
  const dupCodeJson = await dupCodeRes.json();
  assert(dupCodeRes.status === 400, `Duplicate company_code rejected with 400 Bad Request (got ${dupCodeRes.status})`);
  assert(dupCodeJson.error?.code === 'DUPLICATE_COMPANY_CODE', 'Error code is DUPLICATE_COMPANY_CODE');

  console.log('\n--- Test 5: Duplicate Domain Conflict ---');
  const dupDomainRes = await fetch(`${API_BASE}/api/platform/clients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      ...validPayload,
      company_code: 'ABC002', // Different company_code, same domain
    }),
  });
  const dupDomainJson = await dupDomainRes.json();
  assert(dupDomainRes.status === 400, `Duplicate domain rejected with 400 Bad Request (got ${dupDomainRes.status})`);
  assert(dupDomainJson.error?.code === 'DUPLICATE_DOMAIN', 'Error code is DUPLICATE_DOMAIN');

  // ── Test 6: Physical Database & Core Table Verification ─────────────────────
  console.log('\n--- Test 6: Database & Schema Verification ---');
  const { rows: dbRows } = await masterPool.query(
    'SELECT database_name FROM tenant_databases WHERE tenant_id = $1',
    [createdTenantId]
  );
  assert(dbRows.length > 0, 'tenant_databases entry exists in Master DB');
  const tenantDbName = dbRows[0]?.database_name;

  const tenantPool = new Pool({
    connectionString: `postgresql://postgres:${encodeURIComponent(TENANT_DB_PASS)}@localhost:5432/${tenantDbName}`,
  });

  const { rows: tableRows } = await tenantPool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
  );
  assert(
    tableRows.length === 53,
    `Exact Core table count is 53 (52 Core tables + 1 schema_migrations) — actual: ${tableRows.length}`
  );

  // ── Test 7: Client Admin Credential Verification ────────────────────────────
  console.log('\n--- Test 7: Client Admin User & Password Verification ---');
  const { rows: adminUserRows } = await tenantPool.query(
    "SELECT user_id, user_name, email, mobile, password_hash, user_status FROM users WHERE email = 'ashmitha@abc.com'"
  );
  assert(adminUserRows.length === 1, 'Client Admin user exists in tenant users table');
  const adminUser = adminUserRows[0];
  assert(adminUser.user_name === 'Ashmitha P', `Admin user_name is 'Ashmitha P' (got ${adminUser.user_name})`);
  assert(adminUser.mobile === '+919876543210', `Admin mobile is '+919876543210' (got ${adminUser.mobile})`);
  assert(adminUser.user_status === 'active', `Admin user_status is 'active' (got ${adminUser.user_status})`);

  // Verify bcrypt password hash matches
  const match = await bcrypt.compare('Temp@12345', adminUser.password_hash);
  assert(match === true, 'bcrypt.compare(Temp@12345, password_hash) matches successfully');

  // Verify Master DB has NO password
  const { rows: masterTenantRows } = await masterPool.query(
    'SELECT settings FROM tenants WHERE tenant_id = $1',
    [createdTenantId]
  );
  const settingsStr = JSON.stringify(masterTenantRows[0]?.settings || {});
  assert(!settingsStr.includes('Temp@12345'), 'Master DB does NOT contain plain-text password');
  assert(!settingsStr.includes('password_hash'), 'Master DB does NOT contain password hash');

  await tenantPool.end();
  await masterPool.end();

  console.log('\n===============================================================');
  console.log(`   TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('===============================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Unexpected test error:', err);
  process.exit(1);
});
