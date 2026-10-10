require('dotenv').config();
const fs = require('fs');
const masterDb = require('../src/infrastructure/masterDb');

async function run() {
  const sql = fs.readFileSync('./migrations/master/027_allow_zero_workload_and_default_managers.sql', 'utf8');
  await masterDb.query(sql);
  console.log('Migration 027 executed successfully!');

  const res = await masterDb.query(`
    SELECT u.platform_user_name, u.role, d.department_name, m.is_eligible_for_assignment, m.max_workload
    FROM platform_department_members m
    JOIN platform_users u ON u.platform_user_id = m.platform_user_id
    JOIN platform_departments d ON d.department_id = m.department_id
    WHERE m.is_active = true
    ORDER BY d.department_name, u.role, u.platform_user_name
  `);

  console.log('Current Department Members:');
  console.table(res.rows);
  process.exit(0);
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
