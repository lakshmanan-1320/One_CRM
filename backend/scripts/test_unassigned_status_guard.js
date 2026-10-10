require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const ticketsService = require('../src/modules/tickets/tickets.service');

async function testUnassignedStatusGuard() {
  console.log('\n============================================================');
  console.log('   TESTING UNASSIGNED TICKET STATUS GUARD                    ');
  console.log('============================================================\n');

  // Find an unassigned ticket in OPEN status
  const unassignedRes = await masterDb.query(
    `SELECT ticket_id, ticket_number, status, assigned_to
     FROM platform_tickets
     WHERE assigned_to IS NULL AND status = 'OPEN'
     LIMIT 1`
  );

  let ticketId;
  if (unassignedRes.rowCount > 0) {
    ticketId = unassignedRes.rows[0].ticket_id;
    console.log(`[Found existing unassigned ticket] ${unassignedRes.rows[0].ticket_number}`);
  } else {
    // Create an unassigned ticket
    const clientTenantRes = await masterDb.query(`SELECT tenant_id FROM tenants LIMIT 1`);
    const tenantId = clientTenantRes.rows[0].tenant_id;
    const catRes = await masterDb.query(`SELECT category_id FROM platform_ticket_categories LIMIT 1`);
    const categoryId = catRes.rows[0].category_id;

    const authTenant = {
      type: 'tenant',
      panel: 'tenant',
      tenantId,
      clientUserId: '00000000-0000-0000-0000-000000000001',
      user: { user_name: 'Client User' },
    };

    const newTicket = await ticketsService.createClientTicket(authTenant, {
      subject: 'Test Unassigned Guard Ticket',
      description: 'Testing that unassigned ticket cannot move to IN_PROGRESS',
      category_id: categoryId,
      priority: 'MEDIUM',
    });
    ticketId = newTicket.ticket_id;
    // Manually unassign if auto-assigned
    await masterDb.query(`UPDATE platform_tickets SET assigned_to = NULL, status = 'OPEN' WHERE ticket_id = $1`, [ticketId]);
    console.log(`[Created test unassigned ticket] ID: ${ticketId}`);
  }

  const superAdminAuth = {
    panel: 'super_admin',
    role: 'super_admin',
    platformUserId: '00000000-0000-0000-0000-000000000000',
    user: { platform_user_name: 'Platform Super Admin', role: 'super_admin' },
  };

  // Attempt to transition unassigned ticket to IN_PROGRESS directly
  console.log('\nAttempting to set status = IN_PROGRESS on unassigned ticket...');
  try {
    await ticketsService.updatePlatformTicketStatus(superAdminAuth, ticketId, {
      status: 'IN_PROGRESS',
    });
    throw new Error('FAILURE: updatePlatformTicketStatus should have rejected transition on unassigned ticket!');
  } catch (err) {
    if (err.errorCode === 'TICKET_UNASSIGNED' || err.message.includes('unassigned ticket')) {
      console.log(`✓ CORRECTLY REJECTED: "${err.message}" (Error Code: ${err.errorCode})`);
    } else {
      throw err;
    }
  }

  console.log('\n============================================================');
  console.log('   TEST PASSED SUCCESSFULLY!                                ');
  console.log('============================================================\n');

  process.exit(0);
}

testUnassignedStatusGuard().catch((err) => {
  console.error('\n[FATAL ERROR]', err);
  process.exit(1);
});
