/**
 * backend/scripts/test_e2e_real_flow.js
 *
 * END-TO-END VERIFICATION:
 * Dynamic Shift-Based Ticket Auto-Assignment + True Round Robin + Concern Queue Cron.
 *
 * Validates the complete business flow with real database entities:
 *   1. Initial State: Technical Department members (Sukumar, Ashmitha).
 *   2. Flow 1 (OFF_DUTY Escalation): Both members OFF_DUTY -> Client submits ticket ->
 *      Ticket escalates to Super Admin Concern Queue (escalation_reason = 'NO_ON_DUTY_MEMBER').
 *   3. Flow 2 (Shift Starts & Cron Auto-Pickup):
 *      Members assigned to active Saturday shift (09:00 - 19:00 IST).
 *      Background Concern Queue worker executes ->
 *      Escalated ticket is automatically assigned via True Round Robin to 1st member (Sukumar).
 *   4. Flow 3 (True Round Robin Rotation):
 *      Client submits 2nd ticket -> Engine assigns to 2nd member (Ashmitha).
 *      Client submits 3rd ticket -> Engine wraps around and assigns to 1st member (Sukumar).
 *   5. Flow 4 (Capacity Limit & Skip):
 *      When a member reaches max workload (e.g. 5 tickets), engine skips them to the next eligible member.
 *   6. Flow 5 (Super Admin Manual Override):
 *      Manual assignment with override succeeds without corrupting the Round Robin cursor.
 */

require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const ticketsService = require('../src/modules/tickets/tickets.service');
const ticketsRepository = require('../src/modules/tickets/tickets.repository');
const shiftsService = require('../src/modules/platform/shifts/shifts.service');
const { processConcernQueue } = require('../src/modules/tickets/concernQueue.cron');

const logPass = (msg) => console.log(`\x1b[32m[PASS]\x1b[0m ${msg}`);
const logFail = (msg) => {
  console.error(`\x1b[31m[FAIL]\x1b[0m ${msg}`);
  throw new Error(msg);
};
const assert = (cond, msg) => (cond ? logPass(msg) : logFail(msg));

async function runE2E() {
  console.log('\n============================================================');
  console.log('   STARTING END-TO-END TICKET ASSIGNMENT & CRON TEST        ');
  console.log('============================================================\n');

  let testTenant = null;
  let techDept = null;
  let categoryHardware = null;
  let subCatDisplay = null;
  let userSukumar = null;
  let userAshmitha = null;
  let saturdayShift = null;

  try {
    // -------------------------------------------------------------------------
    // 0. Setup Context & Fetch Real Database Entities
    // -------------------------------------------------------------------------
    console.log('[Setup] Loading real database entities...');

    // A. Active Tenant
    const tRes = await masterDb.query(
      `SELECT tenant_id, tenant_name FROM tenants WHERE UPPER(tenant_status) = 'ACTIVE' LIMIT 1`
    );
    assert(tRes.rowCount > 0, `Active client tenant found: ${tRes.rows[0]?.tenant_name}`);
    testTenant = tRes.rows[0];

    // B. Technical Department
    const dRes = await masterDb.query(
      `SELECT department_id, department_name FROM platform_departments WHERE department_name = 'Technical' AND is_active = true`
    );
    assert(dRes.rowCount > 0, 'Technical Department exists and is active');
    techDept = dRes.rows[0];

    // C. Technical Department Category & Sub-Category
    const catRes = await masterDb.query(
      `SELECT c.category_id, c.category_name, sc.category_id as sub_category_id, sc.category_name as sub_category_name
       FROM platform_ticket_categories c
       LEFT JOIN platform_ticket_categories sc ON sc.parent_category_id = c.category_id AND sc.is_active = true
       WHERE c.department_id = $1 AND c.parent_category_id IS NULL AND c.is_active = true
       LIMIT 1`,
      [techDept.department_id]
    );

    if (catRes.rowCount === 0) {
      // Create a test category if none exists
      const newCat = await masterDb.query(
        `INSERT INTO platform_ticket_categories (department_id, category_name, default_priority, is_active)
         VALUES ($1, 'Technical Support', 'high', true)
         RETURNING category_id, category_name`,
        [techDept.department_id]
      );
      categoryHardware = newCat.rows[0];
      subCatDisplay = null;
    } else {
      categoryHardware = { category_id: catRes.rows[0].category_id, category_name: catRes.rows[0].category_name };
      subCatDisplay = catRes.rows[0].sub_category_id
        ? { category_id: catRes.rows[0].sub_category_id, category_name: catRes.rows[0].sub_category_name }
        : null;
    }
    logPass(`Using Category: "${categoryHardware.category_name}"`);

    // D. Fetch Active Members of Technical Department
    // In our new architecture, Manager Sukumar defaults to Ineligible.
    // Verify default and then simulate Super Admin explicitly enabling Manager with max_workload = 5:
    const sukumarCheck = await masterDb.query(
      `SELECT m.is_eligible_for_assignment, m.max_workload 
       FROM platform_department_members m 
       JOIN platform_users u ON u.platform_user_id = m.platform_user_id 
       WHERE u.platform_user_name = 'Sukumar' AND m.department_id = $1`,
      [techDept.department_id]
    );
    if (sukumarCheck.rowCount > 0 && !sukumarCheck.rows[0].is_eligible_for_assignment) {
      logPass(`Manager Sukumar is correctly defaulted to Ineligible (Cap: ${sukumarCheck.rows[0].max_workload})`);
    }

    // Simulate Super Admin enabling Sukumar via toggle for rotation test
    await masterDb.query(
      `UPDATE platform_department_members SET is_eligible_for_assignment = true, max_workload = 5 
       WHERE platform_user_id IN (SELECT platform_user_id FROM platform_users WHERE platform_user_name = 'Sukumar') 
         AND department_id = $1`,
      [techDept.department_id]
    );

    const membersRes = await masterDb.query(
      `SELECT m.department_member_id, m.platform_user_id, u.platform_user_name, u.platform_user_email, m.max_workload
       FROM platform_department_members m
       JOIN platform_users u ON u.platform_user_id = m.platform_user_id
       WHERE m.department_id = $1 AND m.is_active = true AND m.is_eligible_for_assignment = true
       ORDER BY m.created_at ASC, m.department_member_id ASC`,
      [techDept.department_id]
    );
    assert(membersRes.rowCount >= 2, `Found ${membersRes.rowCount} active members in Technical Department`);
    userSukumar = membersRes.rows[0];
    userAshmitha = membersRes.rows[1];
    logPass(`Ring Members: 1st=${userSukumar.platform_user_name}, 2nd=${userAshmitha.platform_user_name}`);

    // E. Saturday Shift
    const sRes = await masterDb.query(
      `SELECT shift_id, shift_name FROM platform_shifts WHERE shift_code = 'morning_shift_first' AND is_active = true`
    );
    assert(sRes.rowCount > 0, 'Saturday Morning Shift (09:00 - 19:00) exists');
    saturdayShift = sRes.rows[0];

    // Reset cursor for Technical Department to ensure clean deterministic test
    await masterDb.query(
      `UPDATE platform_department_assignment_state SET last_assigned_member_id = NULL WHERE department_id = $1`,
      [techDept.department_id]
    );

    // Ensure users initially have NO active shifts so they are OFF_DUTY
    await masterDb.query(
      `DELETE FROM platform_user_shifts WHERE platform_user_id IN ($1, $2)`,
      [userSukumar.platform_user_id, userAshmitha.platform_user_id]
    );

    // Clean up any unassigned test tickets left over in this department to ensure clean queue
    await masterDb.query(
      `DELETE FROM platform_tickets WHERE department_id = $1 AND assigned_to IS NULL`,
      [techDept.department_id]
    );

    // Close any previous open test tickets for these members so their live workload starts at 0
    await masterDb.query(
      `UPDATE platform_tickets SET status = 'CLOSED' WHERE assigned_to IN ($1, $2) AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')`,
      [userSukumar.platform_user_id, userAshmitha.platform_user_id]
    );

    // -------------------------------------------------------------------------
    // FLOW 1: Ticket Creation while OFF_DUTY -> Escalates to Concern Queue
    // -------------------------------------------------------------------------
    console.log('\n--- FLOW 1: Ticket Created while Agents are OFF_DUTY ---');

    const duty1 = await shiftsService.isUserCurrentlyOnShift(userSukumar.platform_user_id);
    assert(duty1.on_duty === false, `${userSukumar.platform_user_name} is currently OFF_DUTY`);

    const authClient = {
      tenantId: testTenant.tenant_id,
      userId: '00000000-0000-0000-0000-000000000001',
      user: { user_name: 'Client Tester', email: 'tester@client.com' },
    };

    const ticket1 = await ticketsService.createClientTicket(authClient, {
      category_id: categoryHardware.category_id,
      sub_category_id: subCatDisplay?.category_id || null,
      subject: 'E2E Test Ticket 1 - Network Outage',
      description: 'System is unreachable. Please inspect switch port.',
    });

    assert(ticket1.ticket_id, `Ticket 1 created: ${ticket1.ticket_number}`);
    assert(ticket1.assigned_to === null, 'Ticket 1 is NOT assigned because all agents are OFF_DUTY');
    assert(ticket1.escalation_reason === 'NO_ON_DUTY_MEMBER', 'Ticket 1 escalated with reason: NO_ON_DUTY_MEMBER');
    logPass('Ticket 1 is successfully waiting in the Super Admin Concern Queue');

    // -------------------------------------------------------------------------
    // FLOW 2: Shift Starts & Concern Queue Cron Worker Picks Up Ticket
    // -------------------------------------------------------------------------
    console.log('\n--- FLOW 2: Shift Starts & Cron Auto-Reassigns Escalated Ticket ---');

    // Assign both members to Saturday Shift (effective today)
    const todayStr = new Date().toISOString().slice(0, 10);
    await masterDb.query(
      `DELETE FROM platform_user_shifts WHERE platform_user_id IN ($1, $2)`,
      [userSukumar.platform_user_id, userAshmitha.platform_user_id]
    );
    await masterDb.query(
      `INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from, is_active)
       VALUES ($1, $2, $3, true), ($4, $2, $3, true)`,
      [userSukumar.platform_user_id, saturdayShift.shift_id, todayStr, userAshmitha.platform_user_id]
    );

    const dutyAfter1 = await shiftsService.isUserCurrentlyOnShift(userSukumar.platform_user_id);
    const dutyAfter2 = await shiftsService.isUserCurrentlyOnShift(userAshmitha.platform_user_id);
    assert(dutyAfter1.on_duty === true, `${userSukumar.platform_user_name} is now ON_DUTY`);
    assert(dutyAfter2.on_duty === true, `${userAshmitha.platform_user_name} is now ON_DUTY`);

    // Trigger the background Concern Queue worker (as the cron does every 60s)
    console.log('[Cron] Executing processConcernQueue()...');
    await processConcernQueue();

    // Re-fetch Ticket 1 from DB
    const refreshedTicket1 = await ticketsRepository.findTicketById(ticket1.ticket_id);
    assert(
      refreshedTicket1.assigned_to === userSukumar.platform_user_id,
      `Ticket 1 automatically assigned by cron to 1st member in ring: ${userSukumar.platform_user_name}`
    );
    assert(refreshedTicket1.status === 'IN_PROGRESS', 'Ticket 1 status automatically transitioned to IN_PROGRESS');
    assert(refreshedTicket1.escalation_reason === null, 'Ticket 1 escalation_reason cleared upon assignment');
    logPass('Concern Queue cron successfully auto-assigned the waiting ticket!');

    // -------------------------------------------------------------------------
    // FLOW 3: True Round Robin Rotation for Subsequent Tickets
    // -------------------------------------------------------------------------
    console.log('\n--- FLOW 3: Subsequent Tickets Follow True Round Robin Rotation ---');

    // Ticket 2 -> Should go to 2nd member (Ashmitha)
    const ticket2 = await ticketsService.createClientTicket(authClient, {
      category_id: categoryHardware.category_id,
      sub_category_id: subCatDisplay?.category_id || null,
      subject: 'E2E Test Ticket 2 - Latency Alert',
      description: 'API response times have degraded.',
    });

    assert(
      ticket2.assigned_to === userAshmitha.platform_user_id,
      `Ticket 2 (${ticket2.ticket_number}) assigned to 2nd member in ring: ${userAshmitha.platform_user_name}`
    );

    // Ticket 3 -> Should wrap around back to 1st member (Sukumar)
    const ticket3 = await ticketsService.createClientTicket(authClient, {
      category_id: categoryHardware.category_id,
      sub_category_id: subCatDisplay?.category_id || null,
      subject: 'E2E Test Ticket 3 - DNS Lookup Failure',
      description: 'Internal DNS resolution is failing.',
    });

    console.log('ticket3 creation result:', {
      ticket_number: ticket3.ticket_number,
      assigned_to: ticket3.assigned_to,
      assigned_to_name: ticket3.assigned_to_name,
      escalation_reason: ticket3.escalation_reason,
      status: ticket3.status,
    });

    assert(
      ticket3.assigned_to === userSukumar.platform_user_id,
      `Ticket 3 (${ticket3.ticket_number}) wrapped around and assigned to: ${userSukumar.platform_user_name}`
    );

    // -------------------------------------------------------------------------
    // FLOW 4: Workload Capacity Constraint & Skip to Next Candidate
    // -------------------------------------------------------------------------
    console.log('\n--- FLOW 4: Capacity Limit (max_workload) Constraint ---');

    // Temporarily set Sukumar's max_workload to his current active count so he is at capacity
    const currentSukumarCount = (
      await masterDb.query(
        `SELECT COUNT(*)::int as cnt FROM platform_tickets WHERE assigned_to = $1 AND status IN ('OPEN', 'IN_PROGRESS')`,
        [userSukumar.platform_user_id]
      )
    ).rows[0].cnt;

    await masterDb.query(
      `UPDATE platform_department_members SET max_workload = $1 WHERE department_member_id = $2`,
      [currentSukumarCount, userSukumar.department_member_id]
    );

    // Ticket 4 -> The ring cursor is on Sukumar, but Sukumar is at full capacity!
    // Engine must skip Sukumar and assign to Ashmitha!
    const ticket4 = await ticketsService.createClientTicket(authClient, {
      category_id: categoryHardware.category_id,
      sub_category_id: subCatDisplay?.category_id || null,
      subject: 'E2E Test Ticket 4 - Capacity Skip Check',
      description: 'Verifying that full-capacity agents are bypassed in Round Robin rotation.',
    });

    assert(
      ticket4.assigned_to === userAshmitha.platform_user_id,
      `Ticket 4 successfully skipped full-capacity member (${userSukumar.platform_user_name}) and assigned to ${userAshmitha.platform_user_name}`
    );

    // Restore Sukumar's max_workload
    await masterDb.query(
      `UPDATE platform_department_members SET max_workload = $1 WHERE department_member_id = $2`,
      [userSukumar.max_workload, userSukumar.department_member_id]
    );

    // -------------------------------------------------------------------------
    // FLOW 5: Super Admin Manual Assignment Override & Cursor Integrity
    // -------------------------------------------------------------------------
    console.log('\n--- FLOW 5: Manual Assignment Override & Cursor Integrity ---');

    // Create a 5th ticket
    const ticket5 = await ticketsService.createClientTicket(authClient, {
      category_id: categoryHardware.category_id,
      sub_category_id: subCatDisplay?.category_id || null,
      subject: 'E2E Test Ticket 5 - Manual Assignment Check',
      description: 'Checking manual reassignment and cursor preservation.',
    });

    // Check department cursor BEFORE manual reassignment
    const cursorBefore = (
      await masterDb.query(
        `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
        [techDept.department_id]
      )
    ).rows[0].last_assigned_member_id;

    const superAdminAuth = {
      panel: 'super_admin',
      role: 'super_admin',
      platformUserId: '00000000-0000-0000-0000-000000000000',
      user: { platform_user_name: 'Platform Super Admin', role: 'super_admin' },
    };

    // Reassign ticket 5 to Sukumar manually with override
    const manuallyAssigned = await ticketsService.manualAssignTicket(superAdminAuth, ticket5.ticket_id, {
      platform_user_id: userSukumar.platform_user_id,
      override_capacity: true,
      override_reason: 'Manager override for critical escalation',
    });

    assert(manuallyAssigned.assigned_to === userSukumar.platform_user_id, 'Ticket 5 manually reassigned to Sukumar');

    // Verify cursor AFTER manual assignment — must NOT have changed!
    const cursorAfter = (
      await masterDb.query(
        `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
        [techDept.department_id]
      )
    ).rows[0].last_assigned_member_id;

    assert(cursorBefore === cursorAfter, 'Round Robin cursor was UNTOUCHED by manual assignment');

    // Reset Sukumar back to Ineligible (manager default)
    await masterDb.query(
      `UPDATE platform_department_members SET is_eligible_for_assignment = false, max_workload = 0 
       WHERE platform_user_id IN (SELECT platform_user_id FROM platform_users WHERE platform_user_name = 'Sukumar') 
         AND department_id = $1`,
      [techDept.department_id]
    );

    console.log('\n============================================================');
    console.log('   ALL END-TO-END FLOWS PASSED WITH 100% SUCCESS!           ');
    console.log('============================================================\n');

    process.exit(0);
  } catch (err) {
    console.error('\n\x1b[31m[E2E FATAL ERROR]\x1b[0m', err);
    process.exit(1);
  }
}

runE2E();
