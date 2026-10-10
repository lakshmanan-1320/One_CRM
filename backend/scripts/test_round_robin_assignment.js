/**
 * backend/scripts/test_round_robin_assignment.js
 *
 * Comprehensive Automated Test Suite for Phase 3A:
 * Shift-Aware Ticket Auto-Assignment + True Round Robin Engine.
 *
 * Validates 12 Production Scenarios:
 *   1.  Normal Round Robin (John -> Priya -> Arun -> John -> Priya -> Arun)
 *   2.  OFF_DUTY member skipped (John -> Arun -> John -> Arun)
 *   3.  Member returns ON_DUTY and naturally resumes in ring
 *   4.  Member at max workload skipped to next eligible candidate
 *   5.  Everyone at max workload -> Escalates to Super Admin Concern Queue (ALL_AGENTS_AT_MAX_WORKLOAD)
 *   6.  Nobody ON_DUTY -> Escalates to Super Admin Concern Queue (NO_ON_DUTY_MEMBER)
 *   7.  No eligible department members -> Escalates with NO_ELIGIBLE_MEMBER
 *   8.  Multiple departments maintain independent Round Robin state
 *   9.  Concurrent ticket creation under load (Serialized atomic execution, zero race conditions)
 *   10. Overnight shift evaluation (22:00 to 06:00 across midnight)
 *   11. Effective shift dates isolation (future/expired shifts rejected)
 *   12. Manual assignment does not touch or advance the automatic Round Robin cursor
 *
 * Usage:
 *   node scripts/test_round_robin_assignment.js
 */

require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const ticketsService = require('../src/modules/tickets/tickets.service');
const ticketsRepository = require('../src/modules/tickets/tickets.repository');
const shiftsService = require('../src/modules/platform/shifts/shifts.service');

const assert = (condition, message) => {
  if (!condition) {
    console.error(`\x1b[31m[FAIL]\x1b[0m ${message}`);
    throw new Error(message);
  }
  console.log(`\x1b[32m[PASS]\x1b[0m ${message}`);
};

async function run() {
  console.log('\n============================================================');
  console.log('   STARTING PHASE 3A ROUND ROBIN ASSIGNMENT TEST SUITE      ');
  console.log('============================================================\n');

  let testTenantId = null;
  let deptSupportId = null;
  let deptTechId = null;
  let deptEmptyId = null;
  let userJohnId = null;
  let userPriyaId = null;
  let userArunId = null;
  let userTechDavidId = null;
  let userTechAlexId = null;
  let shift247Id = null;
  let shiftOvernightId = null;

  try {
    // -------------------------------------------------------------
    // SETUP: Test Fixtures
    // -------------------------------------------------------------
    console.log('[Setup] Creating test tenant, departments, users, and shifts...');

    // 1. Get existing active tenant
    const tenantRes = await masterDb.query(
      `SELECT tenant_id FROM tenants WHERE UPPER(tenant_status) = 'ACTIVE' LIMIT 1`
    );
    if (!tenantRes.rowCount) {
      throw new Error('No active tenant found in database for testing');
    }
    testTenantId = tenantRes.rows[0].tenant_id;

    // 2. Departments
    const deptSupportRes = await masterDb.query(
      `INSERT INTO platform_departments (department_name, department_code, is_active)
       VALUES ('RR Test Support', 'RR_SUPP', true)
       ON CONFLICT (department_code) DO UPDATE SET is_active = true
       RETURNING department_id`
    );
    deptSupportId = deptSupportRes.rows[0].department_id;

    const deptTechRes = await masterDb.query(
      `INSERT INTO platform_departments (department_name, department_code, is_active)
       VALUES ('RR Test Technical', 'RR_TECH', true)
       ON CONFLICT (department_code) DO UPDATE SET is_active = true
       RETURNING department_id`
    );
    deptTechId = deptTechRes.rows[0].department_id;

    const deptEmptyRes = await masterDb.query(
      `INSERT INTO platform_departments (department_name, department_code, is_active)
       VALUES ('RR Test Empty', 'RR_EMPTY', true)
       ON CONFLICT (department_code) DO UPDATE SET is_active = true
       RETURNING department_id`
    );
    deptEmptyId = deptEmptyRes.rows[0].department_id;

    // Clean any prior state in test departments
    await masterDb.query(`DELETE FROM platform_department_assignment_state WHERE department_id IN ($1, $2, $3)`, [
      deptSupportId,
      deptTechId,
      deptEmptyId,
    ]);

    // 3. Platform Users (John, Priya, Arun, David, Alex)
    async function upsertUser(email, name) {
      const uRes = await masterDb.query(
        `INSERT INTO platform_users (platform_user_email, platform_user_name, role, platform_user_status, password_hash)
         VALUES ($1, $2, 'employee', 'active', '$2a$10$abcdefghijklmnopqrstuv')
         ON CONFLICT (platform_user_email) DO UPDATE SET platform_user_status = 'active', platform_user_name = $2
         RETURNING platform_user_id`,
        [email, name]
      );
      return uRes.rows[0].platform_user_id;
    }

    userJohnId = await upsertUser('rr_john@test.com', 'John Support');
    userPriyaId = await upsertUser('rr_priya@test.com', 'Priya Support');
    userArunId = await upsertUser('rr_arun@test.com', 'Arun Support');
    userTechDavidId = await upsertUser('rr_david@test.com', 'David Tech');
    userTechAlexId = await upsertUser('rr_alex@test.com', 'Alex Tech');

    // 4. Shifts
    const allDaysJson = JSON.stringify(['monday','tuesday','wednesday','thursday','friday','saturday','sunday']);

    // 24/7 Shift covering all days (00:00:00 - 23:59:59)
    const shift247Res = await masterDb.query(
      `INSERT INTO platform_shifts (shift_name, shift_code, start_time, end_time, working_days, is_active)
       VALUES ('RR 24x7 Always ON', 'RR_24X7', '00:00:00', '23:59:59', $1::jsonb, true)
       ON CONFLICT (shift_code) DO UPDATE SET is_active = true, start_time = '00:00:00', end_time = '23:59:59', working_days = $1::jsonb
       RETURNING shift_id`,
      [allDaysJson]
    );
    shift247Id = shift247Res.rows[0].shift_id;

    // Overnight Shift (22:00:00 - 06:00:00)
    const shiftOvernightRes = await masterDb.query(
      `INSERT INTO platform_shifts (shift_name, shift_code, start_time, end_time, working_days, is_active)
       VALUES ('RR Overnight Shift', 'RR_NIGHT', '22:00:00', '06:00:00', $1::jsonb, true)
       ON CONFLICT (shift_code) DO UPDATE SET is_active = true, working_days = $1::jsonb
       RETURNING shift_id`,
      [allDaysJson]
    );
    shiftOvernightId = shiftOvernightRes.rows[0].shift_id;

    // Clean prior shift assignments for test users
    await masterDb.query(
      `DELETE FROM platform_user_shifts WHERE platform_user_id IN ($1, $2, $3, $4, $5)`,
      [userJohnId, userPriyaId, userArunId, userTechDavidId, userTechAlexId]
    );

    // Assign all users to 24/7 Shift initially
    for (const uid of [userJohnId, userPriyaId, userArunId, userTechDavidId, userTechAlexId]) {
      await masterDb.query(
        `INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from, is_active)
         VALUES ($1, $2, CURRENT_DATE - INTERVAL '10 days', true)`,
        [uid, shift247Id]
      );
    }

    // Clean prior department memberships
    await masterDb.query(
      `DELETE FROM platform_department_members WHERE department_id IN ($1, $2, $3)`,
      [deptSupportId, deptTechId, deptEmptyId]
    );

    // Clean prior tickets in test departments
    await masterDb.query(
      `DELETE FROM platform_tickets WHERE department_id IN ($1, $2, $3)`,
      [deptSupportId, deptTechId, deptEmptyId]
    );

    // 5. Add members to Support with deterministic created_at timestamps:
    // John (earliest) -> Priya (middle) -> Arun (latest)
    const memberJohnRes = await masterDb.query(
      `INSERT INTO platform_department_members (department_id, platform_user_id, is_active, is_eligible_for_assignment, max_workload, created_at)
       VALUES ($1, $2, true, true, 5, '2026-01-01 10:00:00+00')
       RETURNING department_member_id`,
      [deptSupportId, userJohnId]
    );
    const memberJohnId = memberJohnRes.rows[0].department_member_id;

    const memberPriyaRes = await masterDb.query(
      `INSERT INTO platform_department_members (department_id, platform_user_id, is_active, is_eligible_for_assignment, max_workload, created_at)
       VALUES ($1, $2, true, true, 5, '2026-01-01 10:01:00+00')
       RETURNING department_member_id`,
      [deptSupportId, userPriyaId]
    );
    const memberPriyaId = memberPriyaRes.rows[0].department_member_id;

    const memberArunRes = await masterDb.query(
      `INSERT INTO platform_department_members (department_id, platform_user_id, is_active, is_eligible_for_assignment, max_workload, created_at)
       VALUES ($1, $2, true, true, 5, '2026-01-01 10:02:00+00')
       RETURNING department_member_id`,
      [deptSupportId, userArunId]
    );
    const memberArunId = memberArunRes.rows[0].department_member_id;

    // Technical Department: David -> Alex
    const memberDavidRes = await masterDb.query(
      `INSERT INTO platform_department_members (department_id, platform_user_id, is_active, is_eligible_for_assignment, max_workload, created_at)
       VALUES ($1, $2, true, true, 5, '2026-01-01 11:00:00+00')
       RETURNING department_member_id`,
      [deptTechId, userTechDavidId]
    );
    const memberDavidId = memberDavidRes.rows[0].department_member_id;

    const memberAlexRes = await masterDb.query(
      `INSERT INTO platform_department_members (department_id, platform_user_id, is_active, is_eligible_for_assignment, max_workload, created_at)
       VALUES ($1, $2, true, true, 5, '2026-01-01 11:01:00+00')
       RETURNING department_member_id`,
      [deptTechId, userTechAlexId]
    );
    const memberAlexId = memberAlexRes.rows[0].department_member_id;

    console.log('[Setup] Test data initialized successfully.\n');

    // Helper: Create a ticket
    async function createTestTicket(departmentId, subject = 'Test Support Ticket') {
      const client = await masterDb.getClient();
      try {
        const ticket = await ticketsRepository.createTicket(client, {
          tenant_id: testTenantId,
          requester_name: 'Test Customer',
          requester_email: 'customer@test.com',
          department_id: departmentId,
          subject,
          description: 'Detailed issue description for testing',
          priority: 'medium',
          status: 'OPEN',
          needs_triage: false,
        });
        return ticket;
      } finally {
        client.release();
      }
    }

    // -------------------------------------------------------------
    // TEST 1: Normal Round Robin
    // Expected: John -> Priya -> Arun -> John -> Priya -> Arun
    // -------------------------------------------------------------
    console.log('--- TEST 1: Normal Round Robin ---');
    const t1 = await createTestTicket(deptSupportId, 'Ticket 1');
    const r1 = await ticketsService.tryAutoAssignTicket(t1.ticket_id);
    console.log('r1 result:', r1);
    assert(r1.success && r1.assigned_to === userJohnId, 'Ticket 1 assigned to John (1st in ring)');

    const t2 = await createTestTicket(deptSupportId, 'Ticket 2');
    const r2 = await ticketsService.tryAutoAssignTicket(t2.ticket_id);
    assert(r2.success && r2.assigned_to === userPriyaId, 'Ticket 2 assigned to Priya (2nd in ring)');

    const t3 = await createTestTicket(deptSupportId, 'Ticket 3');
    const r3 = await ticketsService.tryAutoAssignTicket(t3.ticket_id);
    assert(r3.success && r3.assigned_to === userArunId, 'Ticket 3 assigned to Arun (3rd in ring)');

    const t4 = await createTestTicket(deptSupportId, 'Ticket 4');
    const r4 = await ticketsService.tryAutoAssignTicket(t4.ticket_id);
    assert(r4.success && r4.assigned_to === userJohnId, 'Ticket 4 wrapped around and assigned to John');

    const t5 = await createTestTicket(deptSupportId, 'Ticket 5');
    const r5 = await ticketsService.tryAutoAssignTicket(t5.ticket_id);
    assert(r5.success && r5.assigned_to === userPriyaId, 'Ticket 5 assigned to Priya');

    const t6 = await createTestTicket(deptSupportId, 'Ticket 6');
    const r6 = await ticketsService.tryAutoAssignTicket(t6.ticket_id);
    assert(r6.success && r6.assigned_to === userArunId, 'Ticket 6 assigned to Arun');

    // Verify persistent cursor in DB
    const cursor1 = await masterDb.query(
      `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
      [deptSupportId]
    );
    assert(
      cursor1.rows[0].last_assigned_member_id === memberArunId,
      'Department cursor points to Arun (memberArunId)'
    );

    // -------------------------------------------------------------
    // TEST 2: OFF_DUTY Member Skip
    // Priya is set to OFF_DUTY -> John -> Arun -> John -> Arun
    // -------------------------------------------------------------
    console.log('\n--- TEST 2: OFF_DUTY Member Skip ---');
    // Set Priya's shift assignment inactive (OFF_DUTY)
    await masterDb.query(`UPDATE platform_user_shifts SET is_active = false WHERE platform_user_id = $1`, [userPriyaId]);

    const priyaDuty = await shiftsService.isUserCurrentlyOnShift(userPriyaId);
    assert(!priyaDuty.on_duty, 'Priya is confirmed OFF_DUTY');

    // Next after Arun in ring is John
    const t7 = await createTestTicket(deptSupportId, 'Ticket 7');
    const r7 = await ticketsService.tryAutoAssignTicket(t7.ticket_id);
    assert(r7.success && r7.assigned_to === userJohnId, 'Ticket 7 assigned to John');

    // Next after John is Priya (OFF_DUTY) -> must skip Priya and assign Arun!
    const t8 = await createTestTicket(deptSupportId, 'Ticket 8');
    const r8 = await ticketsService.tryAutoAssignTicket(t8.ticket_id);
    assert(r8.success && r8.assigned_to === userArunId, 'Ticket 8 skipped Priya (OFF_DUTY) and assigned to Arun');

    // Next after Arun is John
    const t9 = await createTestTicket(deptSupportId, 'Ticket 9');
    const r9 = await ticketsService.tryAutoAssignTicket(t9.ticket_id);
    assert(r9.success && r9.assigned_to === userJohnId, 'Ticket 9 assigned to John');

    // Next after John is Priya (still OFF_DUTY) -> assigned Arun
    const t10 = await createTestTicket(deptSupportId, 'Ticket 10');
    const r10 = await ticketsService.tryAutoAssignTicket(t10.ticket_id);
    assert(r10.success && r10.assigned_to === userArunId, 'Ticket 10 skipped Priya and assigned to Arun');

    // -------------------------------------------------------------
    // TEST 3: Member Returns ON_DUTY
    // Priya re-activated -> Next turn after John reaches Priya and assigns Priya
    // -------------------------------------------------------------
    console.log('\n--- TEST 3: Member Returns ON_DUTY ---');
    await masterDb.query(`UPDATE platform_user_shifts SET is_active = true WHERE platform_user_id = $1`, [userPriyaId]);

    const priyaDutyBack = await shiftsService.isUserCurrentlyOnShift(userPriyaId);
    assert(priyaDutyBack.on_duty, 'Priya is confirmed ON_DUTY again');

    // Cursor is currently Arun. Next in ring is John.
    const t11 = await createTestTicket(deptSupportId, 'Ticket 11');
    const r11 = await ticketsService.tryAutoAssignTicket(t11.ticket_id);
    assert(r11.success && r11.assigned_to === userJohnId, 'Ticket 11 assigned to John');

    // Next in ring after John is Priya -> Priya is now ON_DUTY -> assigns Priya!
    const t12 = await createTestTicket(deptSupportId, 'Ticket 12');
    const r12 = await ticketsService.tryAutoAssignTicket(t12.ticket_id);
    assert(r12.success && r12.assigned_to === userPriyaId, 'Ticket 12 assigned to Priya naturally resuming in ring');

    // -------------------------------------------------------------
    // TEST 4: One Member at Max Workload
    // John is at capacity -> Skip John and assign next eligible (Priya)
    // -------------------------------------------------------------
    console.log('\n--- TEST 4: One Member at Max Workload ---');
    // Check John's active workload
    const johnCountRes = await masterDb.query(
      `SELECT COUNT(*)::int as count FROM platform_tickets WHERE assigned_to = $1 AND department_id = $2 AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')`,
      [userJohnId, deptSupportId]
    );
    const johnActiveTickets = johnCountRes.rows[0].count;

    // Set John's max_workload exactly equal to his current active tickets so he has 0 headroom
    await masterDb.query(
      `UPDATE platform_department_members SET max_workload = $1 WHERE department_member_id = $2`,
      [johnActiveTickets, memberJohnId]
    );

    // Increase Priya and Arun max_workload so they have plenty of room
    await masterDb.query(
      `UPDATE platform_department_members SET max_workload = 50 WHERE department_member_id IN ($1, $2)`,
      [memberPriyaId, memberArunId]
    );

    // Cursor is currently Priya. Next in ring is Arun.
    const t13 = await createTestTicket(deptSupportId, 'Ticket 13');
    const r13 = await ticketsService.tryAutoAssignTicket(t13.ticket_id);
    assert(r13.success && r13.assigned_to === userArunId, 'Ticket 13 assigned to Arun');

    // Cursor is Arun. Next in ring is John. But John is at MAX WORKLOAD!
    // Must skip John and assign Priya!
    const t14 = await createTestTicket(deptSupportId, 'Ticket 14');
    const r14 = await ticketsService.tryAutoAssignTicket(t14.ticket_id);
    assert(r14.success && r14.assigned_to === userPriyaId, 'Ticket 14 skipped John (max capacity) and assigned to Priya');

    // -------------------------------------------------------------
    // TEST 5: Everyone at Max Workload
    // All members full -> Escalates to Super Admin (ALL_AGENTS_AT_MAX_WORKLOAD)
    // -------------------------------------------------------------
    console.log('\n--- TEST 5: Everyone at Max Workload ---');
    // Set each member's max_workload equal to their current active workload so they are at 100% capacity
    await masterDb.query(
      `UPDATE platform_department_members m
       SET max_workload = GREATEST(1, COALESCE((
         SELECT COUNT(*)::int
         FROM platform_tickets t
         WHERE t.assigned_to = m.platform_user_id
           AND t.department_id = m.department_id
           AND t.status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')
       ), 1))
       WHERE m.department_id = $1`,
      [deptSupportId]
    );

    const t15 = await createTestTicket(deptSupportId, 'Ticket 15');
    const r15 = await ticketsService.tryAutoAssignTicket(t15.ticket_id);
    assert(!r15.success && r15.reason === 'ALL_AGENTS_AT_MAX_WORKLOAD', 'Auto-assignment failed with reason ALL_AGENTS_AT_MAX_WORKLOAD');
    assert(r15.escalated === true, 'Ticket marked as escalated');

    // Verify ticket in DB
    const t15Db = await ticketsRepository.findTicketById(t15.ticket_id);
    assert(t15Db.assigned_to === null, 'Ticket 15 remains unassigned (assigned_to is NULL)');
    assert(t15Db.escalation_reason === 'ALL_AGENTS_AT_MAX_WORKLOAD', 'Ticket 15 escalation_reason is ALL_AGENTS_AT_MAX_WORKLOAD');

    // Verify activity logged
    const activities15 = await masterDb.query(
      `SELECT * FROM platform_ticket_activities WHERE ticket_id = $1 AND activity_type = 'TICKET_ESCALATED_TO_SUPER_ADMIN'`,
      [t15.ticket_id]
    );
    assert(activities15.rowCount > 0, 'Audit activity TICKET_ESCALATED_TO_SUPER_ADMIN was recorded');

    // -------------------------------------------------------------
    // TEST 6: Nobody ON_DUTY
    // Restore capacity, but turn off all shifts -> NO_ON_DUTY_MEMBER
    // -------------------------------------------------------------
    console.log('\n--- TEST 6: Nobody ON_DUTY ---');
    // Restore capacity
    await masterDb.query(`UPDATE platform_department_members SET max_workload = 50 WHERE department_id = $1`, [deptSupportId]);

    // Deactivate shift assignments for all support members
    await masterDb.query(
      `UPDATE platform_user_shifts SET is_active = false WHERE platform_user_id IN ($1, $2, $3)`,
      [userJohnId, userPriyaId, userArunId]
    );

    const t16 = await createTestTicket(deptSupportId, 'Ticket 16');
    const r16 = await ticketsService.tryAutoAssignTicket(t16.ticket_id);
    assert(!r16.success && r16.reason === 'NO_ON_DUTY_MEMBER', 'Auto-assignment failed with reason NO_ON_DUTY_MEMBER');

    const t16Db = await ticketsRepository.findTicketById(t16.ticket_id);
    assert(t16Db.escalation_reason === 'NO_ON_DUTY_MEMBER', 'Ticket 16 escalation_reason is NO_ON_DUTY_MEMBER');

    // -------------------------------------------------------------
    // TEST 7: No Eligible Department Members
    // Empty department with 0 members -> NO_ELIGIBLE_MEMBER
    // -------------------------------------------------------------
    console.log('\n--- TEST 7: No Eligible Department Members ---');
    const t17 = await createTestTicket(deptEmptyId, 'Ticket 17 Empty Dept');
    const r17 = await ticketsService.tryAutoAssignTicket(t17.ticket_id);
    assert(!r17.success && r17.reason === 'NO_ELIGIBLE_MEMBER', 'Auto-assignment failed with reason NO_ELIGIBLE_MEMBER');

    const t17Db = await ticketsRepository.findTicketById(t17.ticket_id);
    assert(t17Db.escalation_reason === 'NO_ELIGIBLE_MEMBER', 'Ticket 17 escalation_reason is NO_ELIGIBLE_MEMBER');

    // -------------------------------------------------------------
    // TEST 8: Multiple Departments Isolation
    // Support and Tech rotate on independent cursors
    // -------------------------------------------------------------
    console.log('\n--- TEST 8: Multiple Departments Isolation ---');
    // Re-enable shifts for all
    await masterDb.query(
      `UPDATE platform_user_shifts SET is_active = true WHERE platform_user_id IN ($1, $2, $3, $4, $5)`,
      [userJohnId, userPriyaId, userArunId, userTechDavidId, userTechAlexId]
    );

    // Reset cursors to null for clean department test
    await masterDb.query(`DELETE FROM platform_department_assignment_state WHERE department_id IN ($1, $2)`, [
      deptSupportId,
      deptTechId,
    ]);

    // Tech Dept: David (1st) -> Alex (2nd)
    const tTech1 = await createTestTicket(deptTechId, 'Tech Ticket 1');
    const rTech1 = await ticketsService.tryAutoAssignTicket(tTech1.ticket_id);
    assert(rTech1.success && rTech1.assigned_to === userTechDavidId, 'Tech Ticket 1 assigned to David');

    // Support Dept: John (1st)
    const tSupp1 = await createTestTicket(deptSupportId, 'Support Ticket 1');
    const rSupp1 = await ticketsService.tryAutoAssignTicket(tSupp1.ticket_id);
    assert(rSupp1.success && rSupp1.assigned_to === userJohnId, 'Support Ticket 1 assigned to John');

    // Tech Dept: Next must be Alex (unaffected by Support Ticket)
    const tTech2 = await createTestTicket(deptTechId, 'Tech Ticket 2');
    const rTech2 = await ticketsService.tryAutoAssignTicket(tTech2.ticket_id);
    assert(rTech2.success && rTech2.assigned_to === userTechAlexId, 'Tech Ticket 2 assigned to Alex (Tech cursor preserved)');

    // Support Dept: Next must be Priya (unaffected by Tech Ticket)
    const tSupp2 = await createTestTicket(deptSupportId, 'Support Ticket 2');
    const rSupp2 = await ticketsService.tryAutoAssignTicket(tSupp2.ticket_id);
    assert(rSupp2.success && rSupp2.assigned_to === userPriyaId, 'Support Ticket 2 assigned to Priya (Support cursor preserved)');

    // -------------------------------------------------------------
    // TEST 9: Concurrent Ticket Creation (Serialized Atomic Execution)
    // Burst of simultaneous tickets assigned without race conditions
    // -------------------------------------------------------------
    console.log('\n--- TEST 9: Concurrent Ticket Creation ---');
    // Reset Support cursor
    await masterDb.query(`DELETE FROM platform_department_assignment_state WHERE department_id = $1`, [deptSupportId]);

    // Create 6 tickets first
    const concurrentTickets = await Promise.all([
      createTestTicket(deptSupportId, 'Concurrent T1'),
      createTestTicket(deptSupportId, 'Concurrent T2'),
      createTestTicket(deptSupportId, 'Concurrent T3'),
      createTestTicket(deptSupportId, 'Concurrent T4'),
      createTestTicket(deptSupportId, 'Concurrent T5'),
      createTestTicket(deptSupportId, 'Concurrent T6'),
    ]);

    // Fire auto-assignment simultaneously
    const concurrentResults = await Promise.all(
      concurrentTickets.map((t) => ticketsService.tryAutoAssignTicket(t.ticket_id))
    );

    const assignees = concurrentResults.map((r) => r.assigned_to);
    console.log('Concurrent Assignees:', assignees);

    // Count assignments per user
    const johnCount = assignees.filter((a) => a === userJohnId).length;
    const priyaCount = assignees.filter((a) => a === userPriyaId).length;
    const arunCount = assignees.filter((a) => a === userArunId).length;

    assert(johnCount === 2, 'John received exactly 2 tickets under concurrent load');
    assert(priyaCount === 2, 'Priya received exactly 2 tickets under concurrent load');
    assert(arunCount === 2, 'Arun received exactly 2 tickets under concurrent load');
    assert(concurrentResults.every((r) => r.success), 'All 6 concurrent tickets assigned successfully');

    // -------------------------------------------------------------
    // TEST 10: Overnight Shift Evaluation (22:00 to 06:00)
    // -------------------------------------------------------------
    console.log('\n--- TEST 10: Overnight Shift Evaluation ---');
    // Assign John to Overnight shift
    await masterDb.query(`DELETE FROM platform_user_shifts WHERE platform_user_id = $1`, [userJohnId]);
    await masterDb.query(
      `INSERT INTO platform_user_shifts (platform_user_id, shift_id, effective_from, is_active)
       VALUES ($1, $2, CURRENT_DATE - INTERVAL '5 days', true)`,
      [userJohnId, shiftOvernightId]
    );

    // Test time 1: 02:30 AM IST (during night shift)
    const nightDate = new Date('2026-10-09T02:30:00+05:30');
    const nightDuty = await shiftsService.isUserCurrentlyOnShift(userJohnId, nightDate);
    assert(nightDuty.on_duty === true, 'John is ON_DUTY at 02:30 AM IST during overnight shift');

    // Test time 2: 14:30 PM IST (outside night shift)
    const dayDate = new Date('2026-10-09T14:30:00+05:30');
    const dayDuty = await shiftsService.isUserCurrentlyOnShift(userJohnId, dayDate);
    assert(dayDuty.on_duty === false, 'John is OFF_DUTY at 14:30 PM IST outside overnight shift');

    // -------------------------------------------------------------
    // TEST 11: Effective Shift Dates Isolation
    // Future shift assignment rejected
    // -------------------------------------------------------------
    console.log('\n--- TEST 11: Effective Shift Dates Isolation ---');
    // Set John's shift effective_from = tomorrow
    await masterDb.query(
      `UPDATE platform_user_shifts SET effective_from = CURRENT_DATE + INTERVAL '1 day' WHERE platform_user_id = $1`,
      [userJohnId]
    );

    const futureDuty = await shiftsService.isUserCurrentlyOnShift(userJohnId, new Date());
    assert(futureDuty.on_duty === false, 'Future shift assignment is correctly evaluated as OFF_DUTY');

    // Restore John to 24/7 active shift
    await masterDb.query(
      `UPDATE platform_user_shifts SET shift_id = $1, effective_from = CURRENT_DATE - INTERVAL '5 days', is_active = true WHERE platform_user_id = $2`,
      [shift247Id, userJohnId]
    );

    // -------------------------------------------------------------
    // TEST 12: Manual Assignment Does Not Corrupt Automatic Cursor
    // -------------------------------------------------------------
    console.log('\n--- TEST 12: Manual Assignment Does Not Corrupt Cursor ---');
    // Record current Support cursor
    const cursorBefore = await masterDb.query(
      `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
      [deptSupportId]
    );
    const cursorMemberBefore = cursorBefore.rows[0]?.last_assigned_member_id;

    // Create a ticket and manually assign it to John
    const tManual = await createTestTicket(deptSupportId, 'Manual Assigned Ticket');
    const superAdminAuth = {
      panel: 'super_admin',
      role: 'super_admin',
      platformUserId: userJohnId,
      user: { platform_user_name: 'Test Super Admin' },
    };

    await ticketsService.manualAssignTicket(superAdminAuth, tManual.ticket_id, {
      platform_user_id: userJohnId,
      override_capacity: true,
      override_reason: 'Testing manual assignment isolation',
    });

    const tManualDb = await ticketsRepository.findTicketById(tManual.ticket_id);
    assert(tManualDb.assigned_to === userJohnId, 'Ticket manually assigned to John');
    assert(tManualDb.escalation_reason === null, 'Ticket escalation_reason cleared upon assignment');

    // Check cursor in DB
    const cursorAfter = await masterDb.query(
      `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
      [deptSupportId]
    );
    const cursorMemberAfter = cursorAfter.rows[0]?.last_assigned_member_id;

    assert(
      cursorMemberBefore === cursorMemberAfter,
      'Automatic Round Robin cursor was UNTOUCHED by manual assignment'
    );

    console.log('\n============================================================');
    console.log('   ALL 12 TEST SCENARIOS PASSED WITH 100% SUCCESS!          ');
    console.log('============================================================\n');
  } catch (err) {
    console.error('\n\x1b[31m[TEST SUITE FAILED]\x1b[0m', err);
    process.exit(1);
  } finally {
    // Teardown test artifacts
    if (deptSupportId && deptTechId && deptEmptyId) {
      await masterDb.query(`DELETE FROM platform_tickets WHERE department_id IN ($1, $2, $3)`, [
        deptSupportId,
        deptTechId,
        deptEmptyId,
      ]).catch(() => {});
      await masterDb.query(`DELETE FROM platform_department_assignment_state WHERE department_id IN ($1, $2, $3)`, [
        deptSupportId,
        deptTechId,
        deptEmptyId,
      ]).catch(() => {});
      await masterDb.query(`DELETE FROM platform_department_members WHERE department_id IN ($1, $2, $3)`, [
        deptSupportId,
        deptTechId,
        deptEmptyId,
      ]).catch(() => {});
      await masterDb.query(`DELETE FROM platform_departments WHERE department_id IN ($1, $2, $3)`, [
        deptSupportId,
        deptTechId,
        deptEmptyId,
      ]).catch(() => {});
    }
    if (userJohnId && userPriyaId && userArunId && userTechDavidId && userTechAlexId) {
      await masterDb.query(`DELETE FROM platform_user_shifts WHERE platform_user_id IN ($1, $2, $3, $4, $5)`, [
        userJohnId,
        userPriyaId,
        userArunId,
        userTechDavidId,
        userTechAlexId,
      ]).catch(() => {});
      await masterDb.query(`DELETE FROM platform_users WHERE platform_user_id IN ($1, $2, $3, $4, $5)`, [
        userJohnId,
        userPriyaId,
        userArunId,
        userTechDavidId,
        userTechAlexId,
      ]).catch(() => {});
    }
    if (shift247Id && shiftOvernightId) {
      await masterDb.query(`DELETE FROM platform_shifts WHERE shift_id IN ($1, $2)`, [
        shift247Id,
        shiftOvernightId,
      ]).catch(() => {});
    }
    process.exit(0);
  }
}

run();
