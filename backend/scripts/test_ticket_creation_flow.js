/**
 * backend/scripts/test_ticket_creation_flow.js
 *
 * Automated verification test suite for Phase 4:
 * Complete Core Ticket Creation Flow (Client Admin -> Super Admin).
 */

require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const ticketsService = require('../src/modules/tickets/tickets.service');
const fs = require('fs');
const path = require('path');

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    testsFailed++;
  }
}

async function run() {
  console.log('====================================================');
  console.log('PHASE 4 VERIFICATION: CORE TICKET CREATION FLOW');
  console.log('====================================================\n');

  try {
    // 1. Setup Test Tenant
    let tenantRes = await masterDb.query(
      `SELECT tenant_id, tenant_name, company_code FROM tenants WHERE tenant_status = 'ACTIVE' LIMIT 1`
    );
    if (!tenantRes.rowCount) {
      tenantRes = await masterDb.query(
        `SELECT tenant_id, tenant_name, company_code FROM tenants LIMIT 1`
      );
    }

    if (!tenantRes.rowCount) {
      // Create a test tenant if database has 0 tenants
      tenantRes = await masterDb.query(
        `INSERT INTO tenants (tenant_name, company_code, tenant_slug, company_email, company_phone, tenant_status)
         VALUES ('Test Client Org', 'TEST_CLIENT_CORP', 'test-client-corp', 'corp@testclient.com', '9999999999', 'ACTIVE')
         RETURNING tenant_id, tenant_name, company_code`
      );
    }
    const tenantA = tenantRes.rows[0];
    console.log(`Using Tenant A: "${tenantA.tenant_name}" (${tenantA.tenant_id})`);

    // Another dummy tenant for isolation test
    const dummyTenantId = '00000000-0000-0000-0000-000000000099';

    // 2. Setup Test Category & Sub-Category
    const catRes = await masterDb.query(
      `SELECT c.category_id, c.department_id, c.category_name, c.default_priority, d.department_name
       FROM platform_ticket_categories c
       INNER JOIN platform_departments d ON d.department_id = c.department_id
       WHERE c.parent_category_id IS NULL AND c.is_active = true AND d.is_active = true
       LIMIT 1`
    );

    if (!catRes.rowCount) {
      throw new Error('No active parent categories found. Please seed or create categories first.');
    }
    const parentCategory = catRes.rows[0];
    console.log(`Using Parent Category: "${parentCategory.category_name}" in Dept "${parentCategory.department_name}"`);

    // Check for a sub-category under this parent
    const subRes = await masterDb.query(
      `SELECT category_id, category_name, default_priority
       FROM platform_ticket_categories
       WHERE parent_category_id = $1 AND is_active = true
       LIMIT 1`,
      [parentCategory.category_id]
    );

    let subCategory = subRes.rowCount ? subRes.rows[0] : null;
    if (subCategory) {
      console.log(`Using Sub-Category: "${subCategory.category_name}" (Priority: ${subCategory.default_priority})`);
    }

    // Client Admin Mock Auth
    const clientAuthA = {
      type: 'tenant',
      panel: 'client_admin',
      tenantId: tenantA.tenant_id,
      userId: '11111111-1111-1111-1111-111111111111',
      user: {
        user_name: 'John Client Admin',
        email: 'john@clienta.com',
      },
    };

    const superAdminAuth = {
      type: 'platform',
      panel: 'super_admin',
      platformUserId: '00000000-0000-0000-0000-000000000001',
      user: {
        platform_user_name: 'Super Admin',
      },
    };

    // ── Test 1: Client Admin Creates Support Ticket ──────────────────────────
    console.log('\n[Test 1] Client Admin Creates Support Ticket');
    const ticketPayload = {
      category_id: parentCategory.category_id,
      sub_category_id: subCategory ? subCategory.category_id : null,
      subject: 'Critical issue with invoices and subscription renewals',
      description: 'Our automated monthly renewal failed and invoices are showing an incorrect total. Please investigate ASAP.',
    };

    const ticket = await ticketsService.createClientTicket(clientAuthA, ticketPayload);

    assert(Boolean(ticket.ticket_id), 'Ticket created with valid UUID');
    assert(/^TCK-\d{4}-\d{5}$/.test(ticket.ticket_number), `Ticket number formatted correctly: "${ticket.ticket_number}"`);
    assert(ticket.tenant_id === tenantA.tenant_id, 'Ticket belongs to Client Admin authenticated tenant');
    assert(ticket.department_id === parentCategory.department_id, `Department automatically derived as "${ticket.department_name}"`);
    assert(ticket.status === 'OPEN', 'Initial ticket status set to OPEN');
    assert(ticket.assigned_to === null, 'assigned_to is NULL (no premature assignment in Phase 4)');

    const expectedPriority = (subCategory ? subCategory.default_priority : parentCategory.default_priority).toLowerCase();
    assert(ticket.priority === expectedPriority, `Priority derived correctly as "${ticket.priority}"`);
    assert(ticket.requester_name === 'John Client Admin', 'Requester name snapshot preserved');
    assert(ticket.requester_email === 'john@clienta.com', 'Requester email snapshot preserved');

    // ── Test 2: Activity Log Timeline ────────────────────────────────────────
    console.log('\n[Test 2] Verify TICKET_CREATED Activity Record');
    assert(Array.isArray(ticket.activities) && ticket.activities.length === 1, 'Initial activity timeline entry exists');
    const act = ticket.activities[0];
    assert(act.activity_type === 'TICKET_CREATED', 'Activity type is TICKET_CREATED');
    assert(act.actor_type === 'client_user', 'Actor type is client_user');
    assert(act.actor_name === 'John Client Admin', 'Actor name recorded in activity');

    // ── Test 3: Client Admin Retrieval & List ────────────────────────────────
    console.log('\n[Test 3] Client Admin Ticket Retrieval');
    const clientList = await ticketsService.listClientTickets(clientAuthA, {});
    assert(clientList.total >= 1, `Client Admin sees ${clientList.total} tickets in their portal`);
    const foundInClient = clientList.tickets.some((t) => t.ticket_id === ticket.ticket_id);
    assert(foundInClient, 'Newly created ticket visible in Client Admin portal');

    const clientDetail = await ticketsService.getClientTicketById(clientAuthA, ticket.ticket_id);
    assert(clientDetail.ticket_id === ticket.ticket_id, 'Client Admin can retrieve full ticket details');

    // ── Test 4: Super Admin Visibility ───────────────────────────────────────
    console.log('\n[Test 4] Super Admin Visibility Across Platform');
    const platformList = await ticketsService.listSuperAdminTickets(superAdminAuth, {});
    assert(platformList.total >= 1, `Super Admin sees ${platformList.total} total platform tickets`);
    const foundInPlatform = platformList.tickets.find((t) => t.ticket_id === ticket.ticket_id);
    assert(Boolean(foundInPlatform), 'Newly created ticket visible to Super Admin');
    assert(foundInPlatform?.client_name === tenantA.tenant_name, `Client name "${foundInPlatform?.client_name}" displayed to Super Admin`);
    assert(foundInPlatform?.department_name === ticket.department_name, `Department name "${foundInPlatform?.department_name}" displayed to Super Admin`);

    const platformDetail = await ticketsService.getSuperAdminTicketById(superAdminAuth, ticket.ticket_id);
    assert(platformDetail.ticket_id === ticket.ticket_id, 'Super Admin can view ticket details');

    // ── Test 5: Tenant Isolation Security ────────────────────────────────────
    console.log('\n[Test 5] Tenant Isolation Security');
    const unauthorizedAuth = {
      type: 'tenant',
      panel: 'client_admin',
      tenantId: dummyTenantId,
      userId: '99999999-9999-9999-9999-999999999999',
      user: { user_name: 'Hacker Admin', email: 'attacker@evil.com' },
    };

    let isolationPassed = false;
    try {
      await ticketsService.getClientTicketById(unauthorizedAuth, ticket.ticket_id);
    } catch (err) {
      isolationPassed = err.statusCode === 404 || err.code === 'TICKET_NOT_FOUND';
    }
    assert(isolationPassed, 'Unauthorized client from another tenant receives 404 / access denied');

    // ── Test 6: Rejection of Invalid / Inactive Classification ─────────────────
    console.log('\n[Test 6] Classification Validation & Tamper Resistance');
    let rejectedInvalidCat = false;
    try {
      await ticketsService.createClientTicket(clientAuthA, {
        category_id: '00000000-0000-0000-0000-000000000000',
        subject: 'Valid subject line',
        description: 'Valid description text long enough.',
      });
    } catch (err) {
      rejectedInvalidCat = err.statusCode === 400 || err.code === 'INVALID_CATEGORY';
    }
    assert(rejectedInvalidCat, 'Rejected non-existent category');

    // ── Test 7: Ticket with File Attachment ────────────────────────────────────
    console.log('\n[Test 7] Ticket with File Attachment');
    const sampleContentBase64 = Buffer.from('This is a test invoice error log sample.').toString('base64');
    const ticketWithAttachment = await ticketsService.createClientTicket(clientAuthA, {
      category_id: parentCategory.category_id,
      subject: 'Error log attachment test for ticket filing',
      description: 'Attached error log to diagnose gateway timeout.',
      attachments: [
        {
          file_name: 'gateway_error.log',
          file_size: 40,
          file_type: 'text/plain',
          file_content_base64: sampleContentBase64,
        },
      ],
    });

    assert(ticketWithAttachment.attachments.length === 1, 'Attachment record created for ticket');
    const att = ticketWithAttachment.attachments[0];
    assert(att.file_name === 'gateway_error.log', `File name "${att.file_name}" matches`);
    const diskPath = path.join(__dirname, '..', att.storage_path);
    const fileExistsOnDisk = fs.existsSync(diskPath);
    assert(fileExistsOnDisk, `File successfully written to disk at ${att.storage_path}`);

    // Clean up test file
    if (fileExistsOnDisk) {
      fs.unlinkSync(diskPath);
    }

    console.log('\n====================================================');
    console.log(`TEST RESULTS: ${testsPassed} PASSED, ${testsFailed} FAILED`);
    console.log('====================================================\n');

    process.exit(testsFailed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Test Suite Failed with Exception:', err);
    process.exit(1);
  }
}

run();
