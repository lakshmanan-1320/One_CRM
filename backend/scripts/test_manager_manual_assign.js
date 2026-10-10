require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const ticketsService = require('../src/modules/tickets/tickets.service');

async function testManagerManualAssign() {
  console.log('\n============================================================');
  console.log('   TESTING MANUAL ASSIGNMENT TO MANAGER & CURSOR INTEGRITY   ');
  console.log('============================================================\n');

  // 1. Get Technical department, Manager Sukumar, Employee Ashmitha
  const deptRes = await masterDb.query(
    `SELECT department_id, department_name FROM platform_departments WHERE department_name = 'Technical'`
  );
  if (!deptRes.rowCount) throw new Error('Technical department not found');
  const dept = deptRes.rows[0];

  const sukumarRes = await masterDb.query(
    `SELECT u.platform_user_id, u.platform_user_name, u.role, m.is_eligible_for_assignment, m.max_workload
     FROM platform_users u
     JOIN platform_department_members m ON m.platform_user_id = u.platform_user_id
     WHERE u.platform_user_name = 'Sukumar' AND m.department_id = $1`,
    [dept.department_id]
  );
  const sukumar = sukumarRes.rows[0];
  console.log(`[Target Manager] ${sukumar.platform_user_name} (${sukumar.role})`);
  console.log(`- is_eligible_for_assignment: ${sukumar.is_eligible_for_assignment}`);
  console.log(`- max_workload: ${sukumar.max_workload}`);

  // 2. Capture cursor before manual assignment
  const stateResBefore = await masterDb.query(
    `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
    [dept.department_id]
  );
  const cursorBefore = stateResBefore.rows[0]?.last_assigned_member_id;
  console.log(`- Cursor before manual assign: ${cursorBefore}`);

  // 3. Create a test ticket
  const clientTenantRes = await masterDb.query(
    `SELECT tenant_id FROM tenants LIMIT 1`
  );
  const tenantId = clientTenantRes.rows[0]?.tenant_id;

  const catRes = await masterDb.query(
    `SELECT category_id FROM platform_ticket_categories WHERE department_id = $1 LIMIT 1`,
    [dept.department_id]
  );
  const categoryId = catRes.rows[0]?.category_id;

  const authTenant = {
    type: 'tenant',
    panel: 'tenant',
    tenantId,
    clientUserId: '00000000-0000-0000-0000-000000000001',
    user: { user_name: 'Client User' },
  };

  const superAdminAuth = {
    panel: 'super_admin',
    role: 'super_admin',
    platformUserId: '00000000-0000-0000-0000-000000000000',
    user: { platform_user_name: 'Platform Super Admin', role: 'super_admin' },
  };

  const newTicket = await ticketsService.createClientTicket(authTenant, {
    subject: 'Manual Escalation to Manager Test',
    description: 'Testing manual assignment to supervisory manager Sukumar',
    category_id: categoryId,
    priority: 'URGENT',
  });
  console.log(`- Created Ticket: ${newTicket.ticket_number} (ID: ${newTicket.ticket_id})`);

  // 4. Capture cursor immediately before manual assignment
  const cursorImmediatelyBefore = (await masterDb.query(
    `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
    [dept.department_id]
  )).rows[0]?.last_assigned_member_id;
  console.log(`- Cursor immediately before manual assign: ${cursorImmediatelyBefore}`);

  // Manually assign ticket to Sukumar (Manager)
  console.log(`- Assigning ticket manually to Manager Sukumar...`);
  const assignedTicket = await ticketsService.manualAssignTicket(superAdminAuth, newTicket.ticket_id, {
    platform_user_id: sukumar.platform_user_id,
    override_shift: true,
    override_reason: 'Urgent escalation assigned directly to department manager',
  });

  if (assignedTicket.assigned_to !== sukumar.platform_user_id) {
    throw new Error(`Expected assigned_to to be Sukumar (${sukumar.platform_user_id}), got ${assignedTicket.assigned_to}`);
  }
  console.log(`✓ Ticket ${newTicket.ticket_number} successfully assigned to Manager Sukumar!`);
  console.log(`- Ticket Status: ${assignedTicket.status}`);

  // 5. Verify cursor after manual assignment — must NOT have changed!
  const cursorImmediatelyAfter = (await masterDb.query(
    `SELECT last_assigned_member_id FROM platform_department_assignment_state WHERE department_id = $1`,
    [dept.department_id]
  )).rows[0]?.last_assigned_member_id;
  console.log(`- Cursor immediately after manual assign: ${cursorImmediatelyAfter}`);

  if (cursorImmediatelyBefore !== cursorImmediatelyAfter) {
    throw new Error(`Cursor mutated during manual assignment! Before: ${cursorImmediatelyBefore}, After: ${cursorImmediatelyAfter}`);
  }
  console.log(`✓ Cursor was 100% UNTOUCHED by manual assignment!`);

  // 6. Verify activity log
  const actRes = await masterDb.query(
    `SELECT activity_type, details FROM platform_ticket_activities WHERE ticket_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [newTicket.ticket_id]
  );
  console.log(`✓ Activity logged: ${actRes.rows[0]?.activity_type} - Details:`, actRes.rows[0]?.details);

  console.log('\n============================================================');
  console.log('   TEST PASSED SUCCESSFULLY!                                ');
  console.log('============================================================\n');

  process.exit(0);
}

testManagerManualAssign().catch((err) => {
  console.error('\n[FATAL TEST ERROR]', err);
  process.exit(1);
});
