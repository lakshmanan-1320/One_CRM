require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const shiftsService = require('../src/modules/platform/shifts/shifts.service');

async function check() {
  console.log('=== REAL DEPARTMENTS & MEMBERS ===');
  const members = await masterDb.query(`
    SELECT m.department_member_id, d.department_name, d.department_id,
           u.platform_user_id, u.platform_user_name, u.platform_user_email,
           m.is_active, m.is_eligible_for_assignment, m.max_workload,
           m.created_at
    FROM platform_department_members m
    JOIN platform_departments d ON d.department_id = m.department_id
    JOIN platform_users u ON u.platform_user_id = m.platform_user_id
    WHERE m.is_active = true
    ORDER BY d.department_name, m.created_at ASC
  `);

  for (const m of members.rows) {
    const duty = await shiftsService.isUserCurrentlyOnShift(m.platform_user_id);
    const workloadRes = await masterDb.query(`
      SELECT COUNT(*)::int AS count
      FROM platform_tickets
      WHERE assigned_to = $1 AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')
    `, [m.platform_user_id]);
    const liveWorkload = workloadRes.rows[0].count;

    console.log(`- Dept: ${m.department_name} | User: ${m.platform_user_name} (${m.platform_user_email})`);
    console.log(`  Duty: ${duty.on_duty ? 'ON_DUTY (' + (duty.shift?.shift_name || 'Active') + ')' : 'OFF_DUTY (' + (duty.reason || 'No shift') + ')'}`);
    console.log(`  Workload: ${liveWorkload} / ${m.max_workload} | Eligible: ${m.is_eligible_for_assignment}`);
  }

  console.log('\n=== CURRENT RR CURSOR STATES ===');
  const cursors = await masterDb.query(`
    SELECT s.department_id, d.department_name, s.last_assigned_member_id, u.platform_user_name as last_assigned_user
    FROM platform_department_assignment_state s
    JOIN platform_departments d ON d.department_id = s.department_id
    LEFT JOIN platform_department_members m ON m.department_member_id = s.last_assigned_member_id
    LEFT JOIN platform_users u ON u.platform_user_id = m.platform_user_id
  `);
  console.log(cursors.rows);

  console.log('\n=== EXISTING PLATFORM SHIFTS ===');
  const shifts = await masterDb.query(`
    SELECT shift_id, shift_name, shift_code, start_time, end_time, working_days, is_active
    FROM platform_shifts
    WHERE is_active = true
  `);
  console.log(shifts.rows);

  process.exit(0);
}

check().catch((err) => {
  console.error(err);
  process.exit(1);
});
