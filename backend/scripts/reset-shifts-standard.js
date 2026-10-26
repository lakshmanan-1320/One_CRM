/**
 * scripts/reset-shifts-standard.js
 *
 * Replaces ALL existing shifts with a standard set that supports 24/7 SLAs:
 *   Morning  06:00–14:00  every day
 *   Evening  14:00–22:00  every day
 *   Night    22:00–06:00  every day (overnight)
 *   General  09:00–18:00  Mon–Fri   (business-hours / office staff)
 *
 * Deletes every shift AND every staff-shift assignment. Staff left without a
 * shift follow the DEFAULT support hours until assigned again in
 * Shift Management → Staff Roster.
 *
 * Usage:
 *   node scripts/reset-shifts-standard.js            # dry run (no changes)
 *   node scripts/reset-shifts-standard.js --confirm  # apply in one transaction
 */

require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { Pool } = require('pg');

const EVERY_DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const STANDARD_SHIFTS = [
  { shift_name: 'Morning Shift', shift_code: 'morning', start_time: '06:00', end_time: '14:00', working_days: EVERY_DAY },
  { shift_name: 'Evening Shift', shift_code: 'evening', start_time: '14:00', end_time: '22:00', working_days: EVERY_DAY },
  { shift_name: 'Night Shift', shift_code: 'night', start_time: '22:00', end_time: '06:00', working_days: EVERY_DAY },
  { shift_name: 'General Shift', shift_code: 'general', start_time: '09:00', end_time: '18:00', working_days: EVERY_DAY.slice(0, 5) },
];

async function run() {
  const apply = process.argv.includes('--confirm');
  const pool = new Pool({ connectionString: process.env.MASTER_DATABASE_URL });
  const client = await pool.connect();
  try {
    const shifts = (await client.query(
      `SELECT s.shift_name, s.shift_code, to_char(s.start_time,'HH24:MI') AS start_time, to_char(s.end_time,'HH24:MI') AS end_time,
              s.working_days, s.is_active,
              (SELECT count(*)::int FROM platform_user_shifts us WHERE us.shift_id = s.shift_id) AS assignments
       FROM platform_shifts s ORDER BY s.created_at`
    )).rows;
    const staff = (await client.query(
      `SELECT DISTINCT u.platform_user_name, s.shift_name
       FROM platform_user_shifts us
       JOIN platform_users u ON u.platform_user_id = us.platform_user_id
       JOIN platform_shifts s ON s.shift_id = us.shift_id
       ORDER BY u.platform_user_name`
    )).rows;

    console.log(`\nCurrent shifts (${shifts.length}) — will be DELETED:`);
    console.table(shifts.map((s) => ({ name: s.shift_name, code: s.shift_code, hours: `${s.start_time}–${s.end_time}`, days: (s.working_days || []).join(','), assignments: s.assignments })));
    console.log(`Staff assignments to delete (${staff.length}):`);
    if (staff.length) console.table(staff);
    console.log('New standard shifts:');
    console.table(STANDARD_SHIFTS.map((s) => ({ name: s.shift_name, code: s.shift_code, hours: `${s.start_time}–${s.end_time}`, days: s.working_days.length === 7 ? 'Every day' : 'Mon–Fri' })));

    if (!apply) {
      console.log('\nDRY RUN — nothing changed. Re-run with --confirm to apply.');
      return;
    }

    await client.query('BEGIN');
    const delAssignments = await client.query('DELETE FROM platform_user_shifts');
    const delShifts = await client.query('DELETE FROM platform_shifts');
    for (const s of STANDARD_SHIFTS) {
      await client.query(
        `INSERT INTO platform_shifts (shift_name, shift_code, start_time, end_time, timezone, working_days, is_active)
         VALUES ($1, $2, $3, $4, 'Asia/Kolkata', $5, true)`,
        [s.shift_name, s.shift_code, s.start_time, s.end_time, JSON.stringify(s.working_days)]
      );
    }
    await client.query('COMMIT');
    console.log(`\nAPPLIED: deleted ${delShifts.rowCount} shift(s) and ${delAssignments.rowCount} assignment(s); created ${STANDARD_SHIFTS.length} standard shifts.`);
    console.log('Staff without a shift now follow the default support hours until assigned in Shift Management → Staff Roster.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('FAILED (rolled back):', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
