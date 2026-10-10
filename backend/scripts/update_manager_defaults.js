require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');

async function main() {
  const res = await masterDb.query(`
    UPDATE platform_department_members
    SET is_eligible_for_assignment = false,
        max_workload = 0,
        updated_at = NOW()
    WHERE platform_user_id IN (
      SELECT platform_user_id FROM platform_users WHERE role = 'manager'
    )
    RETURNING department_member_id, platform_user_id, is_eligible_for_assignment, max_workload
  `);

  console.log(`Updated ${res.rowCount} manager membership records to Ineligible / 0 capacity:`);
  for (const row of res.rows) {
    const u = await masterDb.query(
      'SELECT platform_user_name, role FROM platform_users WHERE platform_user_id = $1',
      [row.platform_user_id]
    );
    console.log(`- User: ${u.rows[0]?.platform_user_name} (${u.rows[0]?.role}) -> Eligible: ${row.is_eligible_for_assignment}, Max Workload: ${row.max_workload}`);
  }

  process.exit(0);
}

main().catch(err => {
  console.error('Error updating manager defaults:', err);
  process.exit(1);
});
