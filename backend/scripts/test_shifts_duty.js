/**
 * backend/scripts/test_shifts_duty.js
 *
 * Comprehensive automated test suite for Phase 2 Dynamic Shift Management & Duty Engine.
 * Run with: node scripts/test_shifts_duty.js
 */

require('dotenv').config();
const assert = require('assert');
const {
  evaluateShiftDuty,
  getZonedTimeComponents,
  createShift,
  getShiftById,
  deleteShift,
  assignMemberToShift,
  isUserCurrentlyOnShift,
  toggleShiftStatus,
} = require('../src/modules/platform/shifts/shifts.service');
const {
  createShiftSchema,
  assignShiftMemberSchema,
} = require('../src/modules/platform/shifts/shifts.validation');
const masterDb = require('../src/infrastructure/masterDb');

async function runTests() {
  console.log('=== [1] Testing Timezone & Helper Functions ===');
  // Tuesday 2026-10-06 02:00:00 IST = 2026-10-05 20:30:00 UTC
  const testDate = new Date('2026-10-05T20:30:00Z');
  const comp = getZonedTimeComponents(testDate, 'Asia/Kolkata');
  assert.strictEqual(comp.dateString, '2026-10-06');
  assert.strictEqual(comp.dayOfWeek, 'Tuesday');
  assert.strictEqual(comp.yesterdayDayOfWeek, 'Monday');
  assert.strictEqual(comp.timeString, '02:00:00');
  console.log('  ✓ Timezone conversion & yesterday calculation verified.');

  console.log('\n=== [2] Testing Daytime Shift Boundaries (09:00 - 18:00, Mon-Fri) ===');
  const daytimeShift = {
    shift_id: 'daytime-1',
    shift_name: 'Day Shift',
    shift_code: 'day_shift',
    start_time: '09:00:00',
    end_time: '18:00:00',
    timezone: 'Asia/Kolkata',
    working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    is_active: true,
  };

  // Monday 08:59:59 IST (03:29:59 UTC) -> OFF
  const res1 = evaluateShiftDuty(daytimeShift, new Date('2026-10-05T03:29:59Z'));
  assert.strictEqual(res1.status, 'OFF_DUTY', '08:59:59 should be OFF_DUTY');
  console.log('  ✓ 08:59:59 IST -> OFF_DUTY');

  // Monday 09:00:00 IST (03:30:00 UTC) -> ON
  const res2 = evaluateShiftDuty(daytimeShift, new Date('2026-10-05T03:30:00Z'));
  assert.strictEqual(res2.status, 'ON_DUTY', '09:00:00 should be ON_DUTY');
  console.log('  ✓ 09:00:00 IST -> ON_DUTY');

  // Monday 13:00:00 IST (07:30:00 UTC) -> ON
  const res3 = evaluateShiftDuty(daytimeShift, new Date('2026-10-05T07:30:00Z'));
  assert.strictEqual(res3.status, 'ON_DUTY', '13:00:00 should be ON_DUTY');
  console.log('  ✓ 13:00:00 IST -> ON_DUTY');

  // Monday 17:59:59 IST (12:29:59 UTC) -> ON
  const res4 = evaluateShiftDuty(daytimeShift, new Date('2026-10-05T12:29:59Z'));
  assert.strictEqual(res4.status, 'ON_DUTY', '17:59:59 should be ON_DUTY');
  console.log('  ✓ 17:59:59 IST -> ON_DUTY');

  // Monday 18:00:00 IST (12:30:00 UTC) -> OFF
  const res5 = evaluateShiftDuty(daytimeShift, new Date('2026-10-05T12:30:00Z'));
  assert.strictEqual(res5.status, 'OFF_DUTY', '18:00:00 should be OFF_DUTY');
  console.log('  ✓ 18:00:00 IST -> OFF_DUTY');

  // Saturday 12:00:00 IST (2026-10-10 06:30:00 UTC) -> OFF (weekend)
  const res6 = evaluateShiftDuty(daytimeShift, new Date('2026-10-10T06:30:00Z'));
  assert.strictEqual(res6.status, 'OFF_DUTY', 'Saturday should be OFF_DUTY');
  console.log('  ✓ Saturday 12:00:00 IST -> OFF_DUTY (non-working day)');

  console.log('\n=== [3] Testing Overnight Shift Boundaries (22:00 - 06:00, Monday ONLY) ===');
  const overnightShift = {
    shift_id: 'overnight-1',
    shift_name: 'Overnight Shift',
    shift_code: 'overnight_shift',
    start_time: '22:00:00',
    end_time: '06:00:00',
    timezone: 'Asia/Kolkata',
    working_days: ['Monday'], // Note: ONLY Monday is in working_days!
    is_active: true,
  };

  // Monday 21:59:59 IST (16:29:59 UTC) -> OFF
  const o1 = evaluateShiftDuty(overnightShift, new Date('2026-10-05T16:29:59Z'));
  assert.strictEqual(o1.status, 'OFF_DUTY', 'Monday 21:59:59 should be OFF_DUTY');
  console.log('  ✓ Monday 21:59:59 IST -> OFF_DUTY');

  // Monday 22:00:00 IST (16:30:00 UTC) -> ON
  const o2 = evaluateShiftDuty(overnightShift, new Date('2026-10-05T16:30:00Z'));
  assert.strictEqual(o2.status, 'ON_DUTY', 'Monday 22:00:00 should be ON_DUTY');
  console.log('  ✓ Monday 22:00:00 IST -> ON_DUTY');

  // Tuesday 02:00:00 IST (20:30:00 UTC on Monday) -> ON
  // Crucial test: Tuesday is NOT in working_days, but Monday WAS, so Tuesday 02:00 is ON!
  const o3 = evaluateShiftDuty(overnightShift, new Date('2026-10-05T20:30:00Z'));
  assert.strictEqual(o3.status, 'ON_DUTY', 'Tuesday 02:00:00 should be ON_DUTY (from Monday overnight)');
  console.log('  ✓ Tuesday 02:00:00 IST -> ON_DUTY (Tuesday NOT in working_days, but Monday was!)');

  // Tuesday 05:59:59 IST (00:29:59 UTC on Tuesday) -> ON
  const o4 = evaluateShiftDuty(overnightShift, new Date('2026-10-06T00:29:59Z'));
  assert.strictEqual(o4.status, 'ON_DUTY', 'Tuesday 05:59:59 should be ON_DUTY');
  console.log('  ✓ Tuesday 05:59:59 IST -> ON_DUTY');

  // Tuesday 06:00:00 IST (00:30:00 UTC on Tuesday) -> OFF
  const o5 = evaluateShiftDuty(overnightShift, new Date('2026-10-06T00:30:00Z'));
  assert.strictEqual(o5.status, 'OFF_DUTY', 'Tuesday 06:00:00 should be OFF_DUTY');
  console.log('  ✓ Tuesday 06:00:00 IST -> OFF_DUTY (threshold reached)');

  // Tuesday 22:00:00 IST -> OFF (Tuesday is not in working_days)
  const o6 = evaluateShiftDuty(overnightShift, new Date('2026-10-06T16:30:00Z'));
  assert.strictEqual(o6.status, 'OFF_DUTY', 'Tuesday 22:00:00 should be OFF_DUTY');
  console.log('  ✓ Tuesday 22:00:00 IST -> OFF_DUTY (Tuesday not a working day)');

  // Monday 02:00:00 IST -> OFF (Sunday was not a working day)
  const o7 = evaluateShiftDuty(overnightShift, new Date('2026-10-04T20:30:00Z'));
  assert.strictEqual(o7.status, 'OFF_DUTY', 'Monday 02:00:00 should be OFF_DUTY (Sunday was not a working day)');
  console.log('  ✓ Monday 02:00:00 IST -> OFF_DUTY (Sunday was not a working day)');

  console.log('\n=== [4] Testing Validation Schemas ===');
  // Disallow equal start and end times (zero-duration shift)
  let failedAsExpected = false;
  try {
    createShiftSchema.parse({
      shift_name: 'Identical Shift',
      shift_code: 'identical_shift',
      start_time: '09:00',
      end_time: '09:00',
      working_days: ['Monday'],
    });
  } catch (err) {
    failedAsExpected = true;
    console.log('  ✓ Equal start/end time rejected as expected:', err.errors[0]?.message);
  }
  assert.strictEqual(failedAsExpected, true, 'Equal start/end time must be rejected');

  // Valid shift payload
  const validParsed = createShiftSchema.parse({
    shift_name: 'Valid Night Shift',
    shift_code: 'valid_night_shift',
    start_time: '22:00',
    end_time: '06:00',
    working_days: ['Monday', 'Tuesday'],
  });
  assert.strictEqual(validParsed.start_time, '22:00:00');
  assert.strictEqual(validParsed.end_time, '06:00:00');
  console.log('  ✓ Valid shift parsed and normalized times successfully.');

  console.log('\n=== [5] Testing Database Operations & History Preservation ===');
  // Clean up any lingering test shifts/assignments
  await masterDb.query(
    "DELETE FROM platform_user_shifts WHERE shift_id IN (SELECT shift_id FROM platform_shifts WHERE shift_code LIKE 'test_shift_%')"
  );
  await masterDb.query("DELETE FROM platform_shifts WHERE shift_code LIKE 'test_shift_%'");
  const testShiftCode = `test_shift_${Date.now()}`;
  const createdShift = await createShift({
    shift_name: 'Automated Test Shift',
    shift_code: testShiftCode,
    start_time: '10:00:00',
    end_time: '19:00:00',
    timezone: 'Asia/Kolkata',
    working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    is_active: true,
  });
  console.log('  ✓ Created test shift in Master DB:', createdShift.shift_id);

  // Duplicate code rejection
  let dupFailed = false;
  try {
    await createShift({
      shift_name: 'Another Shift',
      shift_code: testShiftCode,
      start_time: '09:00:00',
      end_time: '18:00:00',
      working_days: ['Monday'],
    });
  } catch (err) {
    dupFailed = true;
    console.log('  ✓ Duplicate shift_code rejected:', err.code);
  }
  assert.strictEqual(dupFailed, true, 'Duplicate shift code must be rejected');

  // Create a dedicated test user for assignment tests
  const testUserEmail = `test_shift_user_${Date.now()}@example.com`;
  const { rows: testUsers } = await masterDb.query(
    `INSERT INTO platform_users (platform_user_name, platform_user_email, password_hash, platform_user_status)
     VALUES ('Shift Tester', $1, 'hash', 'active')
     RETURNING platform_user_id, platform_user_name`,
    [testUserEmail]
  );
  const testUser = testUsers[0];
  console.log(`  ✓ Created test user ${testUser.platform_user_name} (${testUser.platform_user_id})`);

  // Assign user to test shift
  const asgn = await assignMemberToShift(createdShift.shift_id, {
    platform_user_id: testUser.platform_user_id,
    effective_from: '2026-10-01',
    effective_to: '2026-10-31',
    is_active: true,
  });
  console.log('  ✓ Created shift assignment:', asgn.user_shift_id);

  // Test overlapping assignment rejection
  let overlapRejected = false;
  try {
    await assignMemberToShift(createdShift.shift_id, {
      platform_user_id: testUser.platform_user_id,
      effective_from: '2026-10-15',
      effective_to: '2026-11-15',
      is_active: true,
    });
  } catch (err) {
    overlapRejected = true;
    console.log('  ✓ Overlapping active assignment rejected:', err.code, '-', err.message);
  }
  assert.strictEqual(overlapRejected, true, 'Overlapping shift assignment must be rejected');

  // Test history preservation: deleting shift with assignment must fail!
  let deleteBlocked = false;
  try {
    await deleteShift(createdShift.shift_id);
  } catch (err) {
    deleteBlocked = true;
    console.log('  ✓ Hard delete blocked due to historical assignments:', err.code, '-', err.message);
  }
  assert.strictEqual(deleteBlocked, true, 'Deleting shift with assignments must be blocked');

  // Clean up assignment, test user, and test shift
  await masterDb.query('DELETE FROM platform_user_shifts WHERE user_shift_id = $1', [asgn.user_shift_id]);
  await masterDb.query('DELETE FROM platform_users WHERE platform_user_id = $1', [testUser.platform_user_id]);
  await deleteShift(createdShift.shift_id);
  console.log('  ✓ Cleaned up test assignment, test user, and test shift successfully.');

  console.log('\n========================================');
  console.log('ALL TESTS PASSED WITH 100% SUCCESS!');
  console.log('========================================');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('\n❌ Test failure:', err);
  process.exit(1);
});
