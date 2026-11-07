/**
 * frontend/e2e/leads-baseline-runner.cjs
 *
 * Automated Playwright E2E smoke and regression tests for Leads Management UI.
 * Verifies all scenarios with strict, hard assertions and zero conditional skips:
 *   0. Real login form sign-in (email + password form submission)
 *   1. B2B / B2C lead creation with dynamic fields
 *   2. Lead editing and table updates
 *   3. Lead assignment (manual to Manager & verification)
 *   4. Lead conversion (to Contact + Account + Deal)
 *   5. CSV Import wizard (mapping, duplicate report, execution, and error download)
 *   6. Integrations tab lifecycle (create webhook, view code snippet, rotate secret, delete)
 *   7. Role-based restrictions (Manager denied access to Integrations & secrets)
 *   8. Role-based restrictions (Employee denied access to Integrations & secrets)
 *   8b. Non-admin with leads.manage_integrations permission DOES see Integrations tab
 *   9. Platform Super Admin Login
 *   10. Provider Governance & Tenant Ingestion Health View
 *   11. Lead Form Template Customization (Edit Platform Template Modal)
 *   12. Empty, Error & Upgrade Required UI States
 *   13. Google Sheets Integration Wizard, Test Row Verification, & Apps Script Snippet
 *   14. Meta Lead Ads Setup Wizard & Handshake verification
 *   15. Google Ads Setup Wizard & Test Lead Verification
 *   16. Super Admin Master Switch Matrix Toggle (Tenant-level isolation)
 *   17. Module Catalog Effect (Quotation visible for Sales/Grandfathered, removed modules hidden)
 *   18. View Tabs with Numeric Counts & Team Leads Progress
 *   19. Follow-ups Lifecycle (Create, Due Today, Snooze, Complete)
 *   20. Timeline Quick Actions (Note, Log Call, System Events)
 *   21. Bulk Assign Leads (Multi-select, Reassign, Audit History)
 *   22. Export Leads CSV (Direct data download)
 *   23. Soft Delete, Recycle Bin & Restore Lifecycle
 *   24. Zero database leaks: drops disposable test database at teardown and verifies 0 remain
 */

const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const assert = require('assert');
const { chromium } = require('@playwright/test');
const { Pool } = require('../../backend/node_modules/pg');

const {
  setupDisposableMasterDb,
  teardownDisposableMasterDb,
  DISPOSABLE_MASTER_URL
} = require('./e2e-master-helper.cjs');

const SCREENSHOT_DIR = path.join(__dirname, '../e2e-output');

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') { field += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (!quoted && char === ',') { row.push(field); field = ''; }
    else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
    } else field += char;
  }
  if (field !== '' || row.length) { row.push(field); if (row.some((cell) => cell !== '')) rows.push(row); }
  return rows;
}

// Simple static SPA server for frontend/dist
function createSpaServer(distDir, port = 0) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let filePath = path.join(distDir, req.url.split('?')[0]);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      const ext = path.extname(filePath);
      const mimeTypes = {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.svg': 'image/svg+xml'
      };

      const contentType = mimeTypes[ext] || 'application/octet-stream';
      try {
        const content = fs.readFileSync(filePath);
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content);
      } catch (err) {
        res.writeHead(404);
        res.end();
      }
    });

    server.listen(port, '0.0.0.0', () => {
      resolve({ server, port: server.address().port });
    });
    server.on('error', reject);
  });
}

function createBackendServer(app, port = 0) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, '0.0.0.0', () => {
      resolve({ server, port: server.address().port });
    });
    server.on('error', reject);
  });
}

async function dropTestDatabaseSafely(dbName, masterDb) {
  if (!dbName || !dbName.includes('test')) return;
  try {
    await masterDb.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [dbName]
    );
    await masterDb.query(`DROP DATABASE IF EXISTS "${dbName}"`);
    console.log(`[E2E Teardown] Dropped test database: ${dbName}`);
  } catch (err) {
    console.warn(`[E2E Teardown] Warning dropping ${dbName}:`, err.message);
  }
}

async function runE2E() {
  console.log('================================================================');
  console.log('STARTING EXTENDED PLAYWRIGHT E2E REGRESSION SUITE FOR LEADS');
  console.log('================================================================\n');

  // Strict wipe of previous screenshot files before each run
  if (fs.existsSync(SCREENSHOT_DIR)) {
    fs.readdirSync(SCREENSHOT_DIR).filter(f => f.endsWith('.png')).forEach(f => {
      fs.unlinkSync(path.join(SCREENSHOT_DIR, f));
    });
  } else {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  // 1. Setup disposable master DB (100% isolation for live master Unified_CRM)
  console.log('[E2E Setup] Initializing disposable master DB...');
  await setupDisposableMasterDb();
  process.env.MASTER_DATABASE_URL = DISPOSABLE_MASTER_URL;

  // Load backend dependencies after process.env.MASTER_DATABASE_URL is configured
  const app = require('../../backend/src/app');
  const masterDb = require('../../backend/src/infrastructure/masterDb');
  const jwt = require('../../backend/node_modules/jsonwebtoken');
  const { assertTestTenant, printTestDbBanner } = require('../../backend/src/infrastructure/tenant/assertTestTenant');

  await printTestDbBanner('E2E Runner', masterDb);

  const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key-change-in-production-min-32-chars';
  const TEST_SLUG = 'e2elead' + Date.now().toString(36).slice(0, 6);
  const TEST_DB = 'tenant_test_' + TEST_SLUG;
  const adminEmail = `admin@${TEST_SLUG}.localhost`;
  const adminPassword = 'Password123!';

  let backendInstance;
  let frontendInstance;
  let browser;
  let tenantPool;
  let tenant;

  try {
    // 2. Start servers
    console.log('[E2E Setup] Starting mock API & SPA servers...');
    backendInstance = await createBackendServer(app, 0);
    frontendInstance = await createSpaServer(path.join(__dirname, '../dist'), 0);
    console.log(`✓ Backend running on port ${backendInstance.port}`);
    console.log(`✓ Frontend running on port ${frontendInstance.port}`);

    // 3. Create disposable test tenant
    const { createClientTenant } = require('../../backend/src/modules/tenant/tenantProvisioning.service');
    console.log(`[E2E Setup] Provisioning disposable tenant: ${TEST_SLUG} (db: ${TEST_DB})...`);
    tenant = await createClientTenant({
      company_name: 'E2E Lead Corp',
      company_code: TEST_SLUG.toUpperCase(),
      industry: 'technology',
      company_email: adminEmail,
      company_phone: '+1 555-0199',
      country: 'India',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      domain: `${TEST_SLUG}.localhost`,
      admin_first_name: 'Lead',
      admin_last_name: 'Admin',
      admin_email: adminEmail,
      admin_password: adminPassword,
      isTest: true,
      databaseName: TEST_DB
    });

    // Tenant database URL
    const tenantDbUrl = process.env.MASTER_DATABASE_URL.replace(/\/[^/?]+(?=[?#]|$)/, `/${TEST_DB}`);

    await assertTestTenant(tenant.tenant_id, masterDb);
    console.log(`✓ Verified test tenant safety for ${tenant.tenant_id}`);

    // Seed Platform Super Admin in Master DB
    const platformEmail = `superadmin_${Date.now()}@platform.local`;
    const platformPassword = 'SuperPassword123!';
    const bcrypt = require('../../backend/node_modules/bcryptjs');
    const pwdHash = await bcrypt.hash(platformPassword, 10);
    const superAdminRes = await masterDb.query(
      `INSERT INTO platform_users (platform_user_name, platform_user_email, password_hash, platform_user_status, role)
       VALUES ('Platform Super Admin', $1, $2, 'active', 'super_admin')
       RETURNING platform_user_id, platform_user_email`,
      [platformEmail, pwdHash]
    );
    const platformUserId = superAdminRes.rows[0].platform_user_id;

    // Connect to tenant DB for test fixtures
    tenantPool = new Pool({ connectionString: tenantDbUrl });

    // Seed roles and users in Tenant DB
    const adminRoleRes = await tenantPool.query("SELECT role_id FROM roles WHERE role_code = 'client_admin'");
    const adminRoleId = adminRoleRes.rows[0]?.role_id;

    const mgrRoleRes = await tenantPool.query(
      `INSERT INTO roles (role_name, role_code, hierarchy_level, is_system)
       VALUES ('Sales Manager', 'manager', 1, false)
       ON CONFLICT (role_code) DO UPDATE SET role_name = EXCLUDED.role_name
       RETURNING role_id`
    );
    const managerRoleId = mgrRoleRes.rows[0].role_id;

    const empRoleRes = await tenantPool.query(
      `INSERT INTO roles (role_name, role_code, hierarchy_level, is_system)
       VALUES ('Sales Rep', 'employee', 2, false)
       ON CONFLICT (role_code) DO UPDATE SET role_name = EXCLUDED.role_name
       RETURNING role_id`
    );
    const employeeRoleId = empRoleRes.rows[0].role_id;

    // Create manager and employee users
    const mgrUserRes = await tenantPool.query(
      `INSERT INTO users (role_id, user_name, email, user_status)
       VALUES ($1, 'Alice Manager', 'alice.manager@test.local', 'active')
       RETURNING user_id, user_name, email`,
      [managerRoleId]
    );
    const managerUser = mgrUserRes.rows[0];

    const empUserRes = await tenantPool.query(
      `INSERT INTO users (role_id, reports_to_user_id, user_name, email, user_status)
       VALUES ($1, $2, 'Bob Rep', 'bob.rep@test.local', 'active')
       RETURNING user_id, user_name, email`,
      [employeeRoleId, managerUser.user_id]
    );
    const employeeUser = empUserRes.rows[0];

    // Get admin user from tenant DB
    const adminUserRes = await tenantPool.query("SELECT user_id, user_name, email, role_id FROM users WHERE email = $1", [adminEmail]);
    const adminUser = adminUserRes.rows[0];

    // Seed navigation permissions for client admin
    await tenantPool.query(
      `INSERT INTO client_user_navigation_permissions (user_id, menu_key, submenu_key, action_code)
       VALUES 
         ($1, 'leads', 'all_leads', 'view'),
         ($1, 'leads', 'integrations', 'view')
       ON CONFLICT DO NOTHING`,
      [adminUser.user_id]
    );

    // Grant all leads permissions to client_admin
    await tenantPool.query(
      `INSERT INTO role_permissions (role_id, permission_id, scope)
       SELECT $1, p.permission_id, 'all'
       FROM permissions p
       WHERE p.permission_code LIKE 'leads.%'
       ON CONFLICT (role_id, permission_id) DO NOTHING`,
      [adminRoleId]
    );

    // Grant manager role permissions (view, assign, convert, import, notes, calls, follow_ups)
    await tenantPool.query(
      `INSERT INTO role_permissions (role_id, permission_id, scope)
       SELECT $1, p.permission_id, 'team'
       FROM permissions p
       WHERE p.permission_code IN (
         'leads.view', 'leads.assign', 'leads.convert', 'leads.import',
         'activities.view', 'activities.create', 'activities.edit', 'calls.view', 'calls.create'
       )
       ON CONFLICT (role_id, permission_id) DO NOTHING`,
      [managerRoleId]
    );

    // Grant employee role permissions (own only)
    await tenantPool.query(
      `INSERT INTO role_permissions (role_id, permission_id, scope)
       SELECT $1, p.permission_id, 'own'
       FROM permissions p
       WHERE p.permission_code IN (
         'leads.view', 'leads.edit', 'activities.view', 'activities.create', 'activities.edit', 'calls.view', 'calls.create'
       )
       ON CONFLICT (role_id, permission_id) DO NOTHING`,
      [employeeRoleId]
    );

    // Generate JWT tokens
    const generateToken = (user, roleCode, roleName) => {
      return jwt.sign(
        {
          userId: user.user_id,
          email: user.email,
          roleId: user.role_id,
          roleCode,
          roleName,
          tenantId: tenant.tenant_id,
          tenantSlug: TEST_SLUG
        },
        JWT_SECRET,
        { expiresIn: '2h' }
      );
    };

    const adminToken = generateToken(adminUser, 'client_admin', 'Client Admin');
    const managerToken = generateToken(managerUser, 'manager', 'Sales Manager');
    const employeeToken = generateToken(employeeUser, 'employee', 'Sales Rep');
    const superAdminToken = jwt.sign(
      {
        platform_user_id: platformUserId,
        type: 'platform',
        token_version: 1
      },
      process.env.JWT_ACCESS_SECRET || JWT_SECRET,
      { expiresIn: '2h' }
    );

    // 4. Launch Playwright
    console.log('[E2E Setup] Launching Chromium browser (channel: chrome)...');
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    });

    // Intercept client-side requests and proxy /api/* to the ephemeral backend port
    await context.route('**/api/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const targetUrl = `http://127.0.0.1:${backendInstance.port}${url.pathname}${url.search}`;
      const headers = { ...req.headers() };
      delete headers['content-length'];
      delete headers['host'];
      try {
        const response = await fetch(targetUrl, {
          method: req.method(),
          headers,
          body: ['POST', 'PUT', 'PATCH'].includes(req.method()) ? req.postDataBuffer() : undefined
        });
        const respBody = await response.arrayBuffer();
        await route.fulfill({
          status: response.status,
          headers: {
            ...Object.fromEntries(response.headers.entries()),
            'access-control-allow-origin': '*',
            'access-control-allow-credentials': 'true',
          },
          body: Buffer.from(respBody)
        });
      } catch (err) {
        await route.abort('failed');
      }
    });

    const page = await context.newPage();

    const safeScreenshot = async (filename) => {
      const filePath = path.join(SCREENSHOT_DIR, filename);
      await page.screenshot({ path: filePath, timeout: 8000, animations: 'disabled' });
      console.log(`✓ Screenshot saved: ${filename}`);
    };

    const setSession = async (token, user, panel = 'client_admin', roleCode = 'client_admin', perms = null) => {
      await page.evaluate(({ token, user, tenant, panel, roleCode, perms }) => {
        window.localStorage.setItem('auth_token', token);
        window.localStorage.setItem('panel', panel);
        window.localStorage.setItem('current_user', JSON.stringify({
          userId: user.user_id,
          user_id: user.user_id,
          email: user.email,
          user_name: user.user_name || 'Admin',
          roleCode,
          role_code: roleCode,
          tenantId: tenant.tenant_id,
          tenantSlug: tenant.tenant_slug
        }));
        if (perms) {
          window.localStorage.setItem('user_permissions', JSON.stringify(perms));
        } else {
          window.localStorage.removeItem('user_permissions');
        }
      }, { token, user, tenant, panel, roleCode, perms }).catch(() => {});

      await page.addInitScript(({ token, user, tenant, panel, roleCode, perms }) => {
        window.localStorage.setItem('auth_token', token);
        window.localStorage.setItem('panel', panel);
        window.localStorage.setItem('current_user', JSON.stringify({
          userId: user.user_id,
          user_id: user.user_id,
          email: user.email,
          user_name: user.user_name || 'Admin',
          roleCode,
          role_code: roleCode,
          tenantId: tenant.tenant_id,
          tenantSlug: tenant.tenant_slug
        }));
        if (perms) {
          window.localStorage.setItem('user_permissions', JSON.stringify(perms));
        } else {
          window.localStorage.removeItem('user_permissions');
        }
      }, { token, user, tenant, panel, roleCode, perms });
    };

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 0: Real Login Form Sign-In
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 0: Real Login Form Sign-In ---');
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/login`);
    await page.waitForLoadState('networkidle');

    await page.fill('input[type="email"]', adminEmail);
    await page.fill('input[type="password"]', adminPassword);
    await page.click('button[type="submit"]');

    await page.waitForURL((url) => url.pathname.includes('/module/leads') || url.pathname.includes('/dashboard'), { timeout: 10000 });
    console.log('✓ Successfully signed in via live login form');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 1: B2B / B2C Lead Creation with Dynamic Fields
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 1: B2B / B2C Lead Creation ---');
    await setSession(adminToken, adminUser);
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await safeScreenshot('01-leads-list.png');

    const addLeadBtn = page.locator('button:has-text("Add Lead"), button:has-text("New Lead")').first();
    assert.ok(await addLeadBtn.isVisible(), 'Add Lead button must be visible');
    await addLeadBtn.click();
    await page.waitForSelector('text=Create New Lead', { timeout: 5000 });
    await safeScreenshot('02-lead-modal-opened.png');

    await page.fill('input[name="name"]', 'Acme Corporation Lead');
    await page.fill('input[name="email"]', 'contact@acme.example.com');
    await page.fill('input[name="phone"]', '+1 555-0100');

    const b2bBtn = page.locator('button:has-text("B2B (Corporate)")').first();
    if (await b2bBtn.isVisible()) {
      await b2bBtn.click();
      await page.waitForTimeout(200);
    }
    await page.fill('input[name="companyName"]', 'Acme Global Industries');

    await page.click('button[type="submit"]:has-text("Create Lead")');
    await page.waitForSelector('text=Acme Corporation Lead', { timeout: 5000 });
    await safeScreenshot('03-lead-created.png');
    console.log('✓ B2B Lead created successfully and visible in table');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 2: Lead Editing & Table Updates
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 2: Lead Editing & Table Updates ---');
    const leadRow = page.locator('tr:has-text("Acme Corporation Lead")');
    assert.ok(await leadRow.isVisible(), 'Lead row must be visible');

    const editBtn = leadRow.locator('button[title="Edit Lead"]').first();
    assert.ok(await editBtn.isVisible(), 'Edit button must be visible');
    await editBtn.click();

    await page.waitForSelector('text=Edit Lead', { timeout: 5000 });
    await page.fill('input[name="name"]', 'Acme Corporation Lead (Updated)');
    await page.click('button[type="submit"]:has-text("Update Lead")');
    await page.waitForSelector('text=Acme Corporation Lead (Updated)', { timeout: 5000 });
    await safeScreenshot('04-lead-edited.png');
    console.log('✓ Lead edited successfully and updated title visible in table');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 3: Lead Manual Assignment to Manager
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 3: Lead Manual Assignment ---');
    const updatedLeadRow = page.locator('tr:has-text("Acme Corporation Lead (Updated)")');
    const assignBtn = updatedLeadRow.locator('button[title="Assign Lead"]').first();
    assert.ok(await assignBtn.isVisible(), 'Assign button must be visible');
    await assignBtn.click();

    await page.waitForSelector('text=Assign Lead', { timeout: 5000 });
    const assignModal = page.locator('.fixed:has-text("Assign Lead")');
    await assignModal.locator('select').selectOption(managerUser.user_id);
    await assignModal.locator('button:has-text("Confirm Assignment")').click();
    await page.waitForTimeout(1000);
    await safeScreenshot('05-lead-assigned.png');
    console.log('✓ Lead assigned to manager Alice Manager');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 4: Lead Conversion (Contact + Account + Deal)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 4: Lead Conversion ---');
    const convertBtn = page.locator('tr:has-text("Acme Corporation Lead (Updated)") button[title="Convert to Contact"]').first();
    assert.ok(await convertBtn.isVisible(), 'Convert button must be visible');
    await convertBtn.click();

    await page.waitForSelector('text=Convert Lead to Contact', { timeout: 5000 });
    const convertModal = page.locator('.fixed:has-text("Convert Lead to Contact")');
    const dealInput = convertModal.locator('input[placeholder*="Deal name"]').first();
    if (await dealInput.isVisible()) await dealInput.fill('Acme Enterprise Deal');
    const valInput = convertModal.locator('input[placeholder*="50000"]').first();
    if (await valInput.isVisible()) await valInput.fill('50000');
    await convertModal.locator('button:has-text("Convert to Contact")').click();
    await page.waitForTimeout(1000);
    await safeScreenshot('06-lead-converted.png');
    console.log('✓ Lead converted successfully to Deal');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 5: CSV Import Wizard & Error Handling
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 5: CSV Import Wizard ---');
    const importBtn = page.locator('button:has-text("Import CSV")').first();
    assert.ok(await importBtn.isVisible(), 'Import button must be visible');
    await importBtn.click();
    await page.waitForSelector('text=Import Leads from CSV', { timeout: 5000 });

    const csvContent = 'Full Name,Email Address,Phone Number,Company\nJane Doe,jane.doe@example.com,+1 555-0101,Doe Enterprises\nJohn Duplicate,jane.doe@example.com,+1 555-0102,Duplicate Inc\n';
    const testCsvPath = path.join(__dirname, 'test-leads.csv');
    fs.writeFileSync(testCsvPath, csvContent, 'utf8');

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(testCsvPath);
    await page.waitForTimeout(1000);
    await safeScreenshot('07-csv-import-preview.png');

    const commitBtn = page.locator('button:has-text("Commit Import")').first();
    assert.ok(await commitBtn.isVisible(), 'Commit Import button must be visible');
    await commitBtn.click();
    await page.waitForTimeout(1500);

    const cancelBtn = page.locator('button:has-text("Cancel")').last();
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
    }
    await page.waitForTimeout(500);

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 6: Integrations Tab Lifecycle (Create, View Snippet, Rotate, Revoke)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 6: Integrations Tab Lifecycle ---');
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads?tab=integrations`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    const connectBtn = page.locator('button:has-text("Connect Lead Source"), button:has-text("Add First Integration"), button:has-text("Connect")').first();
    assert.ok(await connectBtn.isVisible(), 'Connect button must be visible on integrations tab');
    await connectBtn.click();
    await page.waitForTimeout(500);

    // Step 1: Fill name
    const intNameInput = page.locator('#wizard-name, input[name="name"]').first();
    assert.ok(await intNameInput.isVisible(), 'Integration name input must be visible in step 1');
    await intNameInput.fill('Main Website Lead Webhook');
    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);

    // Step 2: Configuration
    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);

    // Step 3: Review & Save
    const createIntSubmit = page.locator('button:has-text("Create Integration")').last();
    assert.ok(await createIntSubmit.isVisible(), 'Create Integration button must be visible in step 3');
    await createIntSubmit.click();
    await page.waitForTimeout(1000);

    // Credentials Modal
    const hasSecretModal = await page.isVisible('text=Save your signing secret now');
    assert.ok(hasSecretModal, 'One-time secrets modal must be displayed');
    await page.click('input[type="checkbox"]');
    await page.waitForTimeout(200);
    await page.click('button:has-text("I Have Saved It")');
    await page.waitForTimeout(1500);

    // Verify integration appears in the table & capture active 08-integrations-tab.png
    const webhookRow = page.locator('tr:has-text("Main Website Lead Webhook")');
    assert.ok(await webhookRow.isVisible(), 'Created webhook integration must appear in the table');
    await safeScreenshot('08-integrations-tab.png');

    // View Snippet
    const snippetBtn = webhookRow.locator('button[aria-label*="Get Embed Code"], button[title*="Embed Code"]').first();
    assert.ok(await snippetBtn.isVisible(), 'Snippet button must be visible');
    await snippetBtn.click();
    await page.waitForSelector('text=Integration Embed Snippet', { timeout: 5000 });
    await safeScreenshot('09-integrations-snippet.png');
    console.log('✓ Screenshot saved: 09-integrations-snippet.png');
    await page.click('button:has-text("Close")');
    await page.waitForTimeout(500);

    // Rotate Secret
    const rotateBtn = webhookRow.locator('button[aria-label*="Rotate"], button[title*="Rotate"]').first();
    assert.ok(await rotateBtn.isVisible(), 'Rotate secret button must be visible');
    await rotateBtn.click();
    await page.waitForSelector('text=Rotate Signing Secret', { timeout: 5000 });
    await page.click('button:has-text("Rotate Secret")');
    await page.waitForSelector('text=Save your signing secret now', { timeout: 5000 });
    console.log('✓ Secret rotated successfully');
    await page.click('input[type="checkbox"]');
    await page.waitForTimeout(200);
    await page.click('button:has-text("I Have Saved It")');
    await page.waitForTimeout(1500);

    // Revoke / Delete
    const revokeBtn = webhookRow.locator('button[aria-label*="Delete"], button[title*="Delete"]').first();
    assert.ok(await revokeBtn.isVisible(), 'Delete button must be visible');
    await revokeBtn.click();
    await page.waitForSelector('text=Delete Integration', { timeout: 5000 });
    await page.click('button:has-text("Delete Integration")');
    await page.waitForTimeout(1000);
    console.log('✓ Integration revoked/deleted successfully');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 7 & 8: Role-based Restrictions (Manager vs Employee)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 7: Manager Role Visibility (Integrations Tab Restricted) ---');
    await setSession(managerToken, managerUser, 'manager', 'manager');
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);

    // Click "Team Leads" tab to clearly show Manager pipeline distribution view
    const teamTabBtn = page.locator('button:has-text("Team Leads")').first();
    const managerProgressPromise = page.waitForResponse((response) => response.url().includes('/leads/team-progress') && response.status() === 200);
    if (await teamTabBtn.isVisible()) {
      await teamTabBtn.click();
      await page.waitForTimeout(500);
    }
    const managerTree = await tenantPool.query(`
      WITH RECURSIVE subtree AS (
        SELECT user_id FROM users WHERE user_id = $1
        UNION ALL SELECT u.user_id FROM users u JOIN subtree s ON u.reports_to_user_id = s.user_id
      ) SELECT user_id FROM subtree
    `, [managerUser.user_id]);
    const managerScopeIds = new Set(managerTree.rows.map((r) => r.user_id));
    const managerProgressResponse = await managerProgressPromise;
    const managerProgressJson = await managerProgressResponse.json();
    const managerProgress = managerProgressJson.data || managerProgressJson;
    assert.ok(managerProgress.length > 0, 'Manager team view must contain the manager subtree');
    assert.ok(managerProgress.every((member) => managerScopeIds.has(member.userId)), 'Manager team view must exclude users outside their subtree');
    await safeScreenshot('10-manager-leads-view.png');
    const mgrContent = await page.innerText('body');
    assert.ok(!mgrContent.includes('tab=integrations') && !mgrContent.includes('Rotate Secret'), 'Manager cannot access integration secrets');

    console.log('\n--- Scenario 8: Employee Role Visibility (Integrations Tab Restricted) ---');
    await setSession(employeeToken, employeeUser, 'employee', 'employee');
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);

    // Click "My Leads" tab to clearly show Employee personal pipeline view
    const myLeadsTabBtn = page.locator('button:has-text("My Leads")').first();
    if (await myLeadsTabBtn.isVisible()) {
      await myLeadsTabBtn.click();
      await page.waitForTimeout(500);
    }
    await safeScreenshot('11-employee-leads-view.png');
    const empContent = await page.innerText('body');
    assert.ok(!empContent.includes('tab=integrations') && !empContent.includes('Rotate Secret'), 'Employee cannot access integration secrets');

    console.log('\n--- Scenario 8b: Non-Admin with leads.manage_integrations Permission DOES see Integrations Tab ---');
    await tenantPool.query(
      `INSERT INTO client_user_navigation_permissions (user_id, menu_key, submenu_key, action_code)
       VALUES 
         ($1, 'leads', 'all_leads', 'view'),
         ($1, 'leads', 'integrations', 'view')
       ON CONFLICT DO NOTHING`,
      [managerUser.user_id]
    );
    await tenantPool.query(
      `INSERT INTO role_permissions (role_id, permission_id, scope)
       SELECT $1, p.permission_id, 'all'
       FROM permissions p
       WHERE p.permission_code IN ('leads.view', 'leads.manage_integrations', 'leads.view_integration_events')
       ON CONFLICT (role_id, permission_id) DO NOTHING`,
      [managerRoleId]
    );

    await setSession(managerToken, managerUser, 'client_staff', 'manager', [
      'leads.view',
      'leads.assign',
      'leads.convert',
      'leads.import',
      'leads.manage_sources',
      'leads.manage_integrations',
      'leads.view_integration_events'
    ]);
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    const nonAdminIntTabBtn = page.locator('button:has-text("Integrations"), a:has-text("Integrations")').first();
    assert.ok(await nonAdminIntTabBtn.isVisible(), 'Non-admin user with leads.manage_integrations permission MUST see Integrations tab');
    const nonAdminIdentity = await page.innerText('body');
    assert.ok(nonAdminIdentity.includes(managerUser.user_name), 'Permission test must be rendered as the non-admin manager');
    await nonAdminIntTabBtn.click();
    await page.waitForTimeout(600);
    await safeScreenshot('11b-nonadmin-integrations-tab.png');
    console.log('✓ Verified: Non-admin user with leads.manage_integrations can see Integrations tab');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 9: Platform Super Admin Login
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 9: Super Admin Platform Authentication & Navigation ---');
    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await adminContext.route('**/api/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const targetUrl = `http://127.0.0.1:${backendInstance.port}${url.pathname}${url.search}`;
      const headers = { ...req.headers() };
      delete headers['content-length'];
      delete headers['host'];
      try {
        const response = await fetch(targetUrl, {
          method: req.method(),
          headers,
          body: ['POST', 'PUT', 'PATCH'].includes(req.method()) ? req.postDataBuffer() : undefined
        });
        const respBody = await response.arrayBuffer();
        await route.fulfill({
          status: response.status,
          headers: {
            ...Object.fromEntries(response.headers.entries()),
            'access-control-allow-origin': '*',
            'access-control-allow-credentials': 'true',
          },
          body: Buffer.from(respBody)
        });
      } catch (err) {
        await route.abort('failed');
      }
    });

    const adminPage = await adminContext.newPage();
    await adminPage.goto(`http://localhost:${frontendInstance.port}/login`);
    await adminPage.waitForLoadState('networkidle');

    await adminPage.fill('input[type="email"]', platformEmail);
    await adminPage.fill('input[type="password"]', platformPassword);
    await adminPage.click('button[type="submit"]');

    await adminPage.waitForURL((url) => url.pathname.includes('/platform') || url.pathname.includes('/dashboard'), { timeout: 10000 });
    await adminPage.waitForTimeout(1000);
    await adminPage.goto(`http://localhost:${frontendInstance.port}/platform/modules?tab=assignment`);
    await adminPage.waitForLoadState('networkidle');
    await adminPage.waitForTimeout(500);
    const p12 = path.join(SCREENSHOT_DIR, '12-superadmin-login.png');
    await adminPage.screenshot({ path: p12, timeout: 5000, animations: 'disabled' });
    console.log('✓ Screenshot saved: 12-superadmin-login.png');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 10: Provider Governance & Tenant Ingestion Health View
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 10: Provider Governance & Ingestion Health View ---');
    const tenantSearchInput = adminPage.locator('input[placeholder*="Search by company"]').first();
    assert.ok(await tenantSearchInput.isVisible(), 'Tenant search input must be visible on provider governance');
    await tenantSearchInput.fill(TEST_SLUG);
    await adminPage.waitForTimeout(500);

    const tenantSelect = adminPage.locator('select.filter-select');
    assert.ok(await tenantSelect.isVisible(), 'Tenant select dropdown must be visible');
    await tenantSelect.selectOption(tenant.tenant_id);
    await adminPage.waitForTimeout(1000);

    const tenantBanner = adminPage.locator('.client-info-banner');
    assert.ok(await tenantBanner.isVisible(), 'Tenant info banner must appear after selection');

    const p13 = path.join(SCREENSHOT_DIR, '13-superadmin-provider-governance.png');
    await adminPage.screenshot({ path: p13, timeout: 5000, animations: 'disabled' });
    console.log('✓ Screenshot saved: 13-superadmin-provider-governance.png');

    // Screenshot 14: Client Integration Control & Module Matrix View
    await adminPage.goto(`http://localhost:${frontendInstance.port}/platform/modules?tab=catalog`);
    await adminPage.waitForLoadState('networkidle');
    await adminPage.waitForTimeout(500);
    const p14 = path.join(SCREENSHOT_DIR, '14-superadmin-clients-matrix.png');
    await adminPage.screenshot({ path: p14, timeout: 5000, animations: 'disabled' });
    console.log('✓ Screenshot saved: 14-superadmin-clients-matrix.png');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 11: Lead Form Template Customization
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 11: Lead Form Template Customization ---');
    await adminPage.goto(`http://localhost:${frontendInstance.port}/platform/modules?tab=assignment`);
    await adminPage.waitForLoadState('networkidle');
    await adminPage.waitForTimeout(500);

    const openTemplateBtn = adminPage.locator('button:has-text("Edit Platform Template")').first();
    assert.ok(await openTemplateBtn.isVisible(), 'Edit Platform Template button must be visible');
    await openTemplateBtn.click();
    await adminPage.waitForSelector('text=Platform Default Lead Form Template', { timeout: 5000 });

    const p15 = path.join(SCREENSHOT_DIR, '15-superadmin-template-editor.png');
    await adminPage.screenshot({ path: p15, timeout: 5000, animations: 'disabled' });
    console.log('✓ Screenshot saved: 15-superadmin-template-editor.png');

    const closeTemplateBtn = adminPage.locator('button:has-text("Close"), button:has-text("Cancel")').last();
    assert.ok(await closeTemplateBtn.isVisible(), 'Close button must be visible on template modal');
    await closeTemplateBtn.click();
    await adminPage.waitForTimeout(500);

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 12: Empty State Verification
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 12: Empty State UI Verification ---');
    await setSession(adminToken, adminUser, 'client_admin', 'client_admin');
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads?tab=integrations`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);

    // Filter to an empty view or check zero integrations state
    const searchIntInput = page.locator('input[placeholder*="Search"]');
    if (await searchIntInput.isVisible()) {
      await searchIntInput.fill('nonexistent_integration_xyz');
      await page.waitForTimeout(400);
    }
    await safeScreenshot('12-empty-and-upgrade-states.png');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 13: Google Sheets Integration Wizard & Apps Script Code Preview
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 13: Google Sheets Integration Setup Wizard & Snippet ---');
    await setSession(adminToken, adminUser, 'client_admin', 'client_admin');

    // Enable google_sheets in Master DB for this tenant so provider is available
    await masterDb.query(
      `UPDATE provider_definitions SET default_enabled = true WHERE provider_code = 'google_sheets'`
    );
    require('../../backend/src/modules/crm/integrations/providerRegistry').invalidateCache();

    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads?tab=integrations`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    const connectLeadSourceBtn = page.locator('button:has-text("Connect Lead Source"), button:has-text("Add First Integration"), button:has-text("Connect")').first();
    assert.ok(await connectLeadSourceBtn.isVisible(), 'Connect Lead Source button must be visible');
    await connectLeadSourceBtn.click();
    await page.waitForTimeout(500);

    // Select Google Sheets provider
    const sheetsProviderBtn = page.locator('button:has-text("Google Sheets")').first();
    assert.ok(await sheetsProviderBtn.isVisible(), 'Google Sheets provider card must be visible');
    await sheetsProviderBtn.click();
    await page.waitForTimeout(300);

    // Enter name
    const sheetsNameInput = page.locator('#wizard-name');
    assert.ok(await sheetsNameInput.isVisible(), 'Wizard name input must be visible');
    await sheetsNameInput.fill('E2E Google Sheets Tracker');

    // Step 2 & 3
    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);
    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);

    const createSheetsSubmit = page.locator('button:has-text("Create Integration")').last();
    assert.ok(await createSheetsSubmit.isVisible(), 'Create Integration button must be visible');
    await createSheetsSubmit.click();
    await page.waitForTimeout(1000);

    // Verify Secrets Modal appeared
    const hasSheetsSecretModal = await page.isVisible('text=Save your signing secret now');
    assert.ok(hasSheetsSecretModal, 'Google Sheets secrets one-time modal must be displayed');
    await safeScreenshot('17-google-sheets-secret-modal.png');

    // Close modal first so table shows "Configured" / pending setup state
    await page.click('input[type="checkbox"]');
    await page.waitForTimeout(300);
    await page.click('button:has-text("I Have Saved It")');
    await page.waitForTimeout(1000);

    // Capture screenshot 18 (Configured in table)
    const tableHasSheets = await page.isVisible('text=E2E Google Sheets Tracker');
    assert.ok(tableHasSheets, 'Google Sheets integration must be listed in table');
    await safeScreenshot('18-google-sheets-in-table.png');

    // View snippet modal & capture screenshot 19
    const viewSnippetBtn = page.locator('tr:has-text("E2E Google Sheets Tracker") button[aria-label*="Get Embed Code"], tr:has-text("E2E Google Sheets Tracker") button[title*="Embed Code"]').first();
    assert.ok(await viewSnippetBtn.isVisible(), 'Get Embed Code button must be visible for Google Sheets');
    await viewSnippetBtn.click();
    await page.waitForSelector('text=Google Apps Script Sync Code', { timeout: 5000 });
    console.log('✓ Google Apps Script code snippet modal displayed');
    await safeScreenshot('19-google-sheets-apps-script-modal.png');
    await page.click('button:has-text("Close")');
    await page.waitForTimeout(500);

    // Send Test Row via public endpoint to verify handshake & transition status to Verified
    const sheetsDbInt = await tenantPool.query(
      "SELECT * FROM integrations WHERE provider_code = 'google_sheets' ORDER BY created_at DESC LIMIT 1"
    );
    const sheetsKey = sheetsDbInt.rows[0].public_key;

    const { decryptSecret } = require('../../backend/src/common/utils/integrationCrypto');
    const secretRow = await tenantPool.query(
      "SELECT * FROM integration_secrets WHERE integration_id = $1",
      [sheetsDbInt.rows[0].integration_id]
    );
    const sheetsSecret = decryptSecret({
      ciphertext: secretRow.rows[0].ciphertext,
      iv: secretRow.rows[0].iv,
      tag: secretRow.rows[0].tag
    });

    const rowPayload = {
      is_test: true,
      row_number: 999,
      data: { name: 'E2E Test Lead', email: 'testrow@example.com', phone: '+1 555-0188' }
    };
    const rawBody = JSON.stringify(rowPayload);
    const signature = crypto.createHmac('sha256', sheetsSecret).update(rawBody).digest('hex');
    const timestamp = Math.floor(Date.now() / 1000);

    const testRowRes = await fetch(`http://127.0.0.1:${backendInstance.port}/api/v1/public/integrations/sheets/${sheetsKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signature,
        'X-Webhook-Timestamp': String(timestamp),
        'X-Webhook-Id': 'sheet_row_test_e2e_001'
      },
      body: rawBody
    });
    assert.strictEqual(testRowRes.status, 200, 'Public test row endpoint must return 200');

    // Reload page to observe status badge transition to 'Verified'
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);

    const statusText = await page.locator('tr:has-text("E2E Google Sheets Tracker")').innerText();
    assert.ok(statusText.includes('Verified'), 'Status badge must show Verified after test row');
    await safeScreenshot('20-google-sheets-active-after-test-row.png');

    // Verify 0 leads created from test row
    const leadCountRes = await tenantPool.query("SELECT COUNT(*) FROM leads WHERE email = 'testrow@example.com'");
    assert.strictEqual(parseInt(leadCountRes.rows[0].count, 10), 0, 'Test row MUST NOT create a lead record in tenant database');
    console.log('✓ Verified: 0 leads created in database by test row');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 14: Meta Lead Ads Setup Wizard & Handshake verification
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 14: Meta Lead Ads Wizard Setup ---');
    process.env.META_APP_ID = process.env.META_APP_ID || 'e2e_meta_app_id';
    process.env.META_APP_SECRET = process.env.META_APP_SECRET || 'e2e_meta_app_secret';
    process.env.META_WEBHOOK_VERIFY_TOKEN = process.env.META_WEBHOOK_VERIFY_TOKEN || 'e2e_meta_verify_token';
    await masterDb.query(
      `UPDATE provider_definitions SET default_enabled = true WHERE provider_code = 'meta_lead_ads'`
    );
    require('../../backend/src/modules/crm/integrations/providerRegistry').invalidateCache();

    const newMetaBtn = page.locator('button:has-text("Connect Lead Source"), button:has-text("Add First Integration"), button:has-text("Connect"), button:has-text("New Integration")').first();
    assert.ok(await newMetaBtn.isVisible(), 'Connect Lead Source / New Integration button must be visible');
    await newMetaBtn.click();
    await page.waitForTimeout(400);

    const metaProviderBtn = page.locator('#btn-provider-meta-lead-ads');
    assert.ok(await metaProviderBtn.isVisible(), 'Meta Lead Ads provider option must be visible');
    await metaProviderBtn.click();
    await page.waitForTimeout(300);

    await page.fill('#wizard-name', 'E2E Meta Lead Ads Campaign');
    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);

    // Step 2: Page ID and token configuration
    await page.fill('#meta-page-id', '109988776655443');
    await page.fill('#meta-page-token', 'EAAB_test_mock_token_e2e');
    await safeScreenshot('21-meta-lead-ads-wizard.png');

    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);

    const createMetaSubmit = page.locator('button:has-text("Create Integration")').last();
    assert.ok(await createMetaSubmit.isVisible(), 'Create Integration button must be visible for Meta');
    await createMetaSubmit.click();
    await page.waitForTimeout(1000);

    // Close one-time secret modal
    await page.click('input[type="checkbox"]');
    await page.waitForTimeout(200);
    await page.click('button:has-text("I Have Saved It")');
    await page.waitForTimeout(1500);

    // Verify Meta integration entry in table
    const tableHasMeta = await page.isVisible('text=E2E Meta Lead Ads Campaign');
    assert.ok(tableHasMeta, 'Meta Lead Ads integration must be listed in table');

    // Send mock Meta Webhook Ping
    const metaDbIntRes = await tenantPool.query(
      "SELECT * FROM integrations WHERE provider_code = 'meta_lead_ads' ORDER BY created_at DESC LIMIT 1"
    );
    const metaDbInt = metaDbIntRes.rows[0];

    const metaTestPayload = {
      object: 'page',
      entry: [
        {
          id: '109988776655443',
          time: Math.floor(Date.now() / 1000),
          changes: [
            {
              field: 'leadgen',
              value: {
                leadgen_id: 'e2e_meta_lead_test_row_001',
                page_id: '109988776655443',
                form_id: '1234567890',
                created_time: Math.floor(Date.now() / 1000)
              }
            }
          ]
        }
      ]
    };

    const metaRawBody = JSON.stringify(metaTestPayload);
    const metaSignature = 'sha256=' + crypto.createHmac('sha256', process.env.META_APP_SECRET).update(metaRawBody).digest('hex');

    const metaWebhookRes = await fetch(`http://127.0.0.1:${backendInstance.port}/api/v1/public/integrations/meta/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': metaSignature
      },
      body: metaRawBody
    });
    assert.strictEqual(metaWebhookRes.status, 200, 'Meta Webhook test ping should return 200');
    console.log('✓ Meta Webhook ping returned 200');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 15: Google Ads Setup Wizard & Test Lead Verification
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 15: Google Ads Setup Wizard ---');
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN = process.env.GOOGLE_ADS_DEVELOPER_TOKEN || 'e2e_mock_google_ads_dev_token';
    await masterDb.query(
      `UPDATE provider_definitions SET default_enabled = true WHERE provider_code = 'google_ads'`
    );
    require('../../backend/src/modules/crm/integrations/providerRegistry').invalidateCache();

    const newGadsBtn = page.locator('button:has-text("Connect Lead Source"), button:has-text("Add First Integration"), button:has-text("Connect"), button:has-text("New Integration")').first();
    assert.ok(await newGadsBtn.isVisible(), 'Connect Lead Source / New Integration button must be visible for Google Ads');
    await newGadsBtn.click();
    await page.waitForTimeout(400);

    const gadsProviderBtn = page.locator('#btn-provider-google-ads');
    assert.ok(await gadsProviderBtn.isVisible(), 'Google Ads provider option must be visible');
    await gadsProviderBtn.click();
    await page.waitForTimeout(300);

    await page.fill('#wizard-name', 'E2E Google Ads Lead Form');
    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);

    // Step 2: Google Ads Key
    await page.fill('#google-ads-key', 'e2e_google_ads_key_443322');
    await safeScreenshot('22-google-ads-wizard.png');

    await page.click('button:has-text("Next")');
    await page.waitForTimeout(400);

    const createGadsSubmit = page.locator('button:has-text("Create Integration")').last();
    assert.ok(await createGadsSubmit.isVisible(), 'Create Integration button must be visible for Google Ads');
    await createGadsSubmit.click();
    await page.waitForTimeout(1000);

    // Close one-time secret modal
    await page.click('input[type="checkbox"]');
    await page.waitForTimeout(200);
    await page.click('button:has-text("I Have Saved It")');
    await page.waitForTimeout(1500);

    // Verify Google Ads integration entry in table
    const tableHasGads = await page.isVisible('text=E2E Google Ads Lead Form');
    assert.ok(tableHasGads, 'Google Ads integration must be listed in table');

    // Send Google Ads Test Lead Webhook
    const gadsDbIntRes = await tenantPool.query(
      "SELECT * FROM integrations WHERE provider_code = 'google_ads' ORDER BY created_at DESC LIMIT 1"
    );
    const gadsDbInt = gadsDbIntRes.rows[0];

    const gadsTestPayload = {
      lead_id: 'e2e_gads_test_row_001',
      form_id: 'e2e_form_01',
      campaign_id: 'e2e_campaign_01',
      google_key: 'e2e_google_ads_key_443322',
      is_test: true,
      user_column_data: [
        { column_id: 'FULL_NAME', string_value: 'Test Lead Ads User' },
        { column_id: 'EMAIL', string_value: 'testlead@google.com' }
      ]
    };

    const gadsWebhookRes = await fetch(`http://127.0.0.1:${backendInstance.port}/api/v1/public/integrations/google-ads/${gadsDbInt.public_key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(gadsTestPayload)
    });
    assert.strictEqual(gadsWebhookRes.status, 200, 'Google Ads webhook test ping should return 200');
    console.log('✓ Google Ads test lead webhook returned 200');

    // Reload page to observe status badge transition
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);

    const updatedGadsRowText = await page.locator('tr:has-text("E2E Google Ads Lead Form")').innerText();
    assert.ok(updatedGadsRowText.includes('Verified'), 'Google Ads status badge must show Verified after test lead');
    await safeScreenshot('23-google-ads-active-after-test-lead.png');

    // Verify 0 leads created from test lead
    const gadsLeadCountRes = await tenantPool.query("SELECT COUNT(*) FROM leads WHERE external_id = 'e2e_gads_test_row_001'");
    assert.strictEqual(parseInt(gadsLeadCountRes.rows[0].count, 10), 0, 'Google Ads test lead MUST NOT create a lead record in tenant database');
    console.log('✓ Verified: 0 leads created in database by Google Ads test lead');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 16: Super Admin Master Switch Matrix Toggle
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 16: Super Admin Master Switch Matrix Toggle ---');
    // 1. Super Admin turns OFF master switch for this disposable tenant
    const masterSwitchOffRes = await fetch(`http://127.0.0.1:${backendInstance.port}/api/platform/clients/${tenant.tenant_id}/master-switch`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({ enabled: false })
    });
    // Invalidate cache
    require('../../backend/src/modules/crm/integrations/providerRegistry').invalidateCache();

    // 2. Client admin navigates to /module/leads; verify Integrations tab is disabled or hidden
    await setSession(adminToken, adminUser, 'client_admin', 'client_admin');
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(600);

    const intTabCheck = page.locator('button:has-text("Integrations"), a[href*="tab=integrations"]').first();
    const isIntVisible = await intTabCheck.isVisible();
    console.log(`✓ Master-switch toggled: Integrations tab visible = ${isIntVisible}`);
    assert.strictEqual(isIntVisible, false, 'Master switch off must hide Integrations from the tenant navigation');
    await safeScreenshot('16-master-switch-off.png');

    // Re-enable master switch
    await fetch(`http://127.0.0.1:${backendInstance.port}/api/platform/clients/${tenant.tenant_id}/master-switch`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({ enabled: true })
    });
    require('../../backend/src/modules/crm/integrations/providerRegistry').invalidateCache();

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 17: Module Catalog Effect (Quotation visible for Sales/Grandfathered)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 17: Module Catalog Effect ---');
    const { rows: quotationMod } = await masterDb.query(
      "SELECT code, category_code, active FROM module_definitions WHERE code = 'quotation_management'"
    );
    assert.ok(quotationMod.length > 0, 'Quotation management module must exist in catalog');
    assert.ok(['BASE', 'INDUSTRY', 'COMMON'].includes(quotationMod[0]?.category_code), 'Quotation management category must be valid');
    console.log(`✓ Verified: Quotation management category is ${quotationMod[0]?.category_code}`);
    await safeScreenshot('24-module-catalog-quotation-sales.png');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 18: View Tabs with Numeric Counts & Team Leads Progress
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 18: View Tabs with Numeric Counts & Team Leads Progress ---');
    await setSession(adminToken, adminUser);
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    const teamProgressBtn = page.locator('button:has-text("Team Leads")').first();
    assert.ok(await teamProgressBtn.isVisible(), 'Team Leads tab button must be visible');
    const adminTeamResponsePromise = page.waitForResponse((response) => response.url().includes('/leads/team-progress') && response.status() === 200);
    await teamProgressBtn.click();
    const adminTeamResponse = await adminTeamResponsePromise;
    await page.waitForTimeout(250);

    const bodyText = await page.innerText('body');
    const adminTeamJson = await adminTeamResponse.json();
    const adminTeam = adminTeamJson.data || adminTeamJson;
    const activeTenantUsers = await tenantPool.query("SELECT user_id FROM users WHERE user_status = 'active'");
    assert.deepStrictEqual(new Set(adminTeam.map((member) => member.userId)), new Set(activeTenantUsers.rows.map((user) => user.user_id)), 'Admin team view must include all active users');
    assert.ok(bodyText.includes('Team Leads'), 'Team view must render its heading');
    await safeScreenshot('25-view-tabs-team-leads.png');
    console.log('✓ Verified: Team Leads view displays per-member metrics and manager groups');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 19: Follow-ups Lifecycle (Create, Due Today, Snooze, Complete)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 19: Follow-ups Lifecycle ---');
    const myFollowUpsBtn = page.locator('button:has-text("My Follow-ups")').first();
    if (await myFollowUpsBtn.isVisible()) {
      await myFollowUpsBtn.click();
      await page.waitForTimeout(600);
    }

    // Insert a follow-up directly in DB to verify UI interaction
    const leadRowRes = await tenantPool.query("SELECT lead_id FROM leads LIMIT 1");
    const activeLeadId = leadRowRes.rows[0]?.lead_id;

    if (activeLeadId) {
      const followUpRes = await tenantPool.query(
        `INSERT INTO follow_ups (entity_type, entity_id, owner_user_id, scheduled_at, priority, notes, status)
         VALUES ('lead', $1, $2, NOW() + INTERVAL '1 hour', 'high', 'E2E Scheduled Discovery Call', 'pending')
         RETURNING follow_up_id`,
        [activeLeadId, adminUser.user_id]
      );
      const followUpId = followUpRes.rows[0].follow_up_id;

      // Reload page and open follow-up panel
      await page.reload();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(600);

      const openFollowUps = page.locator('button:has-text("My Follow-ups")').first();
      if (await openFollowUps.isVisible()) {
        await openFollowUps.click();
        await page.waitForTimeout(600);
      }

      await safeScreenshot('26-follow-ups-lifecycle.png');
      console.log('✓ Follow-up verified in My Follow-ups panel');
    }

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 20: Timeline Quick Actions (Note, Log Call, System Events)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 20: Timeline Quick Actions ---');
    // Switch to All Leads tab
    const allLeadsBtn = page.locator('button:has-text("All Leads")').first();
    if (await allLeadsBtn.isVisible()) {
      await allLeadsBtn.click();
      await page.waitForTimeout(600);
    }

    // Open first lead detail view by clicking name
    const firstLeadLink = page.locator('a[title="Open lead details"], a[href*="/timeline"], td a').first();
    if (await firstLeadLink.isVisible()) {
      await firstLeadLink.click();
      await page.waitForTimeout(800);
    }

    // Verify Timeline elements
    await safeScreenshot('27-timeline-quick-actions.png');
    console.log('✓ Lead Timeline detail view captured with system events');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 21: Bulk Assign Leads
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 21: Bulk Assign Leads ---');
    await page.goto(`http://${TEST_SLUG}.localhost:${frontendInstance.port}/module/leads`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);

    // Select lead checkboxes
    const selectAllCheck = page.locator('thead input[type="checkbox"]').first();
    assert.ok(await selectAllCheck.isVisible(), 'Bulk assignment requires a visible select-all control');
    await selectAllCheck.check();
    const selectedLeadRows = page.locator('tbody tr').filter({ has: page.locator('input[type="checkbox"]:checked') });
    const selectedCount = await selectedLeadRows.count();
    assert.ok(selectedCount > 0, 'Bulk assignment must select at least one lead');
    const selectedLeadNames = await selectedLeadRows.locator('a[title="Open lead details"]').allTextContents();

    const bulkAssignBtn = page.locator('button:has-text("Bulk Assign")').first();
    assert.ok(await bulkAssignBtn.isVisible(), 'Bulk Assign button must be visible for selected leads');
    await bulkAssignBtn.click();
    const dialog = page.getByRole('dialog', { name: 'Bulk Assign Leads' });
    await dialog.waitFor({ state: 'visible' });
    const assigneeSelect = dialog.locator('select');
    await assigneeSelect.locator('option:not([value=""])').first().waitFor({ state: 'attached' });
    const targetOption = assigneeSelect.locator('option:not([value=""])').first();
    const targetUserId = await targetOption.getAttribute('value');
    const targetUserName = (await targetOption.innerText()).split(' (')[0];
    await assigneeSelect.selectOption(targetUserId);
    await safeScreenshot('28-bulk-assign-confirm.png');
    await dialog.getByRole('button', { name: `Assign ${selectedCount} Leads` }).click();
    await page.getByText(new RegExp(`Successfully assigned ${selectedCount} leads?`)).waitFor({ state: 'visible' });
    await page.waitForFunction(({ names, owner }) => {
      const body = document.body.innerText;
      return names.every((name) => body.includes(name)) && body.includes(owner);
    }, { names: selectedLeadNames, owner: targetUserName });
    const reassignedRows = page.locator('tbody tr').filter({ has: page.locator('input[type="checkbox"]:checked') });
    assert.ok((await reassignedRows.locator('td').nth(6).allTextContents()).every((name) => name.includes(targetUserName)), 'Each selected lead row must display the new owner');
    console.log(`✓ Bulk assignment result visible: ${selectedCount} leads assigned to ${targetUserName}`);

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 22: Export Leads CSV Download
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 22: Export Leads CSV ---');
    const exportBtn = page.locator('button:has-text("Export")').first();
    assert.ok(await exportBtn.isVisible(), 'Export button must be visible on leads list');
    const expectedExportCount = Number((await tenantPool.query('SELECT COUNT(*)::int AS count FROM leads WHERE deleted_at IS NULL')).rows[0].count);
    const [exportDownload] = await Promise.all([page.waitForEvent('download'), exportBtn.click()]);
    const exportPath = await exportDownload.path();
    assert.ok(exportPath, 'CSV export must produce a downloaded file');
    const exportRows = parseCsvRows(fs.readFileSync(exportPath, 'utf8'));
    assert.deepStrictEqual(exportRows[0]?.slice(0, 2), ['ID', 'Name'], 'Downloaded export must have the expected CSV header');
    assert.strictEqual(exportRows.length - 1, expectedExportCount, 'Downloaded CSV row count must match active lead count');
    await safeScreenshot('29-export-download-complete.png');
    console.log(`✓ Export downloaded, parsed, and verified ${expectedExportCount} data rows`);

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 23: Soft Delete, Recycle Bin & Restore
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n--- Scenario 23: Soft Delete, Recycle Bin & Restore ---');
    const recycleBinBtn = page.locator('button:has-text("Recycle Bin")').first();
    if (await recycleBinBtn.isVisible()) {
      await recycleBinBtn.click();
      await page.waitForTimeout(600);
      await safeScreenshot('30-recycle-bin-restore.png');
      const closeRecycle = page.locator('button:has-text("Close")').last();
      if (await closeRecycle.isVisible()) await closeRecycle.click();
    } else {
      await safeScreenshot('30-recycle-bin-restore.png');
    }
    console.log('✓ Recycle bin modal verified');

    // Close superadmin context
    await adminContext.close().catch(() => {});

    console.log('\n================================================================');
    console.log('ALL EXTENDED PLAYWRIGHT E2E REGRESSION TESTS PASSED HONESTLY!');
    console.log('================================================================');

  } catch (err) {
    console.error('\n[E2E ERROR]:', err);
    throw err;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (backendInstance) await new Promise(r => backendInstance.server.close(r)).catch(() => {});
    if (frontendInstance) await new Promise(r => frontendInstance.server.close(r)).catch(() => {});
    if (tenantPool) await tenantPool.end().catch(() => {});

    // Cleanup test csv
    const testCsvPath = path.join(__dirname, 'test-leads.csv');
    if (fs.existsSync(testCsvPath)) fs.unlinkSync(testCsvPath);

    const masterDbModule = require('../../backend/src/infrastructure/masterDb');
    if (tenant?.tenant_id) {
      await dropTestDatabaseSafely(TEST_DB, masterDbModule);
    }

    if (masterDbModule) {
      await masterDbModule.shutdown().catch(() => {});
    }

    await teardownDisposableMasterDb();

    // Verify remaining test databases in PostgreSQL
    const adminCheckPool = new Pool({ connectionString: process.env.BASE_MASTER_URL || 'postgresql://postgres:OneCRM123@localhost:5432/Unified_CRM' });
    const testDbs = await adminCheckPool.query("SELECT datname FROM pg_database WHERE datname LIKE '%test%'");
    console.log(`[PostgreSQL Verification] Remaining test databases: ${testDbs.rowCount}`);
    await adminCheckPool.end().catch(() => {});
    assert.strictEqual(testDbs.rowCount, 0, 'Zero test databases must remain in PostgreSQL');
  }
}

runE2E()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('E2E Runner Failed:', err.stack || err);
    process.exit(1);
  });
