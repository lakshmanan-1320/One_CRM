/**
 * backend/scripts/seed_sample_shifts.js
 *
 * Seeds initial dynamic shifts for Super Admin demonstration.
 */

require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const shiftsService = require('../src/modules/platform/shifts/shifts.service');

async function seed() {
  console.log('Seeding dynamic shifts...');

  const sampleShifts = [
    {
      shift_name: 'Morning Shift',
      shift_code: 'morning_shift',
      start_time: '09:00:00',
      end_time: '18:00:00',
      timezone: 'Asia/Kolkata',
      working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      is_active: true,
    },
    {
      shift_name: 'General Shift',
      shift_code: 'general_shift',
      start_time: '10:00:00',
      end_time: '19:00:00',
      timezone: 'Asia/Kolkata',
      working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      is_active: true,
    },
    {
      shift_name: 'Evening Shift',
      shift_code: 'evening_shift',
      start_time: '14:00:00',
      end_time: '23:00:00',
      timezone: 'Asia/Kolkata',
      working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      is_active: true,
    },
    {
      shift_name: 'Overnight Night Shift',
      shift_code: 'night_shift',
      start_time: '22:00:00',
      end_time: '06:00:00',
      timezone: 'Asia/Kolkata',
      working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      is_active: true,
    },
    {
      shift_name: 'Custom Weekend Support',
      shift_code: 'weekend_shift',
      start_time: '11:30:00',
      end_time: '20:30:00',
      timezone: 'Asia/Kolkata',
      working_days: ['Saturday', 'Sunday'],
      is_active: true,
    },
  ];

  for (const s of sampleShifts) {
    try {
      const created = await shiftsService.createShift(s);
      console.log(`  ✓ Created shift: ${created.shift_name} (${created.shift_code})`);
    } catch (err) {
      if (err.code === 'DUPLICATE_SHIFT_CODE') {
        console.log(`  - Shift ${s.shift_code} already exists.`);
      } else {
        console.error(`  ✗ Error creating ${s.shift_code}:`, err.message);
      }
    }
  }

  // Assign user ashmitha to General Shift if not assigned
  const { rows: users } = await masterDb.query(
    "SELECT platform_user_id, platform_user_name FROM platform_users WHERE platform_user_status = 'active' LIMIT 1"
  );
  if (users.length > 0) {
    const user = users[0];
    const { rows: shiftRows } = await masterDb.query(
      "SELECT shift_id FROM platform_shifts WHERE shift_code = 'general_shift' LIMIT 1"
    );
    if (shiftRows.length > 0) {
      try {
        await shiftsService.assignMemberToShift(shiftRows[0].shift_id, {
          platform_user_id: user.platform_user_id,
          effective_from: '2026-10-01',
          effective_to: null,
          is_active: true,
        });
        console.log(`  ✓ Assigned user ${user.platform_user_name} to General Shift.`);
      } catch (err) {
        if (err.code === 'OVERLAPPING_SHIFT_ASSIGNMENT') {
          console.log(`  - User ${user.platform_user_name} already has an active shift assignment.`);
        } else {
          console.error(`  ✗ Error assigning user:`, err.message);
        }
      }
    }
  }

  console.log('Seeding complete.');
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
