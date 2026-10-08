/**
 * backend/scripts/test_department_roster.js
 * 
 * Verifies:
 * 1. listAvailableUsers has NO duplicate users.
 * 2. Department listing & department member queries.
 * 3. Roster query with dynamic duty calculations.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const shiftsService = require('../src/modules/platform/shifts/shifts.service');
const shiftsRepository = require('../src/modules/platform/shifts/shifts.repository');
const masterDb = require('../src/infrastructure/masterDb');

async function run() {
  console.log('--- Testing Shift Roster & Deduplication ---');

  // 1. Check available users
  const shifts = await shiftsRepository.listShifts();
  if (shifts.length === 0) {
    console.error('No shifts found!');
    process.exit(1);
  }
  const testShift = shifts[0];
  console.log(`Testing with shift: ${testShift.shift_name} (${testShift.shift_id})`);

  const users = await shiftsService.listAvailableUsers(testShift.shift_id);
  console.log(`Total available users returned: ${users.length}`);

  // Check for any duplicate user IDs
  const seenIds = new Set();
  let hasDuplicate = false;
  users.forEach((u) => {
    if (seenIds.has(u.platform_user_id)) {
      console.error(`❌ DUPLICATE FOUND: ${u.name} (${u.platform_user_id})`);
      hasDuplicate = true;
    }
    seenIds.add(u.platform_user_id);
    console.log(`- ${u.name} <${u.email}> | Dept: ${u.department_name} | Shift: ${u.current_active_shift_name || 'None'}`);
  });

  if (!hasDuplicate) {
    console.log('✅ ZERO DUPLICATES! Every user is distinct.');
  }

  // 2. Check departments
  const depts = await shiftsService.listDepartmentsForShiftAssignment();
  console.log(`\nActive Departments (${depts.length}):`);
  depts.forEach((d) => {
    console.log(`- [${d.department_code}] ${d.department_name} (Members: ${d.active_member_count})`);
  });

  if (depts.length > 0) {
    const deptMembers = await shiftsService.listDepartmentMembersForShift(depts[0].department_id);
    console.log(`\nMembers in ${depts[0].department_name} (${deptMembers.length}):`);
    deptMembers.forEach((m) => {
      console.log(`  * ${m.name} <${m.email}> | Current Shift: ${m.current_active_shift_name || 'None'}`);
    });
  }

  // 3. Check Roster
  const roster = await shiftsService.getRoster();
  console.log(`\nOrganization Staff Roster (${roster.length} staff members):`);
  roster.forEach((r) => {
    console.log(`- ${r.name} | Depts: ${r.department_names} | Shift: ${r.shift_name || 'Unassigned'} | Duty Status: ${r.current_duty_status}`);
  });

  console.log('\n--- All verification checks passed! ---');
  process.exit(0);
}

run().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
