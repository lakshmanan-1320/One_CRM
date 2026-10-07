require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const shiftsService = require('../src/modules/platform/shifts/shifts.service');

async function check() {
  const { rows } = await masterDb.query("SELECT platform_user_id, platform_user_name FROM platform_users WHERE platform_user_status = 'active' LIMIT 1");
  const user = rows[0];
  const duty = await shiftsService.isUserCurrentlyOnShift(user.platform_user_id);
  console.log('User:', user.platform_user_name);
  console.log('Duty Result:', duty);
  const onDutyUsers = await shiftsService.getOnDutyUsers();
  console.log('Currently On-Duty count:', onDutyUsers.length);
  console.log('On-Duty list:', onDutyUsers);
  process.exit(0);
}
check();
