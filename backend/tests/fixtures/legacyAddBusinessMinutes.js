/**
 * Frozen copy of the pre-045 SLA business-minutes algorithm, used only by tests
 * to prove the new calendar engine reproduces it exactly.
 */
const { getZonedTimeComponents } = require("../../src/modules/platform/shifts/shifts.service");

function parseTimeStr(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = String(timeStr).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function advanceToNextCalendarDayStart(currentDate, timezone, targetMinutesFromMidnight) {
  const zoned = getZonedTimeComponents(currentDate, timezone);
  const [curH, curM] = zoned.timeString.split(':').map(Number);
  const curMins = curH * 60 + curM;
  const minutesTillMidnight = 1440 - curMins;
  return new Date(currentDate.getTime() + (minutesTillMidnight + targetMinutesFromMidnight) * 60 * 1000);
}

function advanceToTimeToday(currentDate, timezone, targetMinutesFromMidnight) {
  const zoned = getZonedTimeComponents(currentDate, timezone);
  const [curH, curM] = zoned.timeString.split(':').map(Number);
  const curMins = curH * 60 + curM;
  if (curMins < targetMinutesFromMidnight) {
    return new Date(currentDate.getTime() + (targetMinutesFromMidnight - curMins) * 60 * 1000);
  } else {
    return advanceToNextCalendarDayStart(currentDate, timezone, targetMinutesFromMidnight);
  }
}

/**
 * Calculates a future Date by adding working business minutes, respecting shifts and weekends.
 * Outside working hours: pauses the countdown and resumes when working hours begin.
 *
 * @param {Date|string|number} startDate
 * @param {number} minutesToAdd
 * @param {object} [shift] - { start_time, end_time, timezone, working_days }
 * @returns {Date}
 */
function addBusinessMinutes(startDate, minutesToAdd, shift = null) {
  const timezone = shift?.timezone || 'Asia/Kolkata';
  const startTimeStr = shift?.start_time || '09:00:00';
  const endTimeStr = shift?.end_time || '18:00:00';
  const workingDays = (Array.isArray(shift?.working_days) ? shift.working_days : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
    .map((d) => String(d).toLowerCase());

  const startMins = parseTimeStr(startTimeStr);
  const endMins = parseTimeStr(endTimeStr);
  const isOvernight = startMins > endMins;

  let remainingMinutes = Math.max(0, Math.round(Number(minutesToAdd) || 0));
  let cursor = startDate instanceof Date ? new Date(startDate.getTime()) : new Date(startDate);

  if (remainingMinutes === 0) {
    return cursor;
  }

  // Safety guard against infinite loops (max 500 loop cycles)
  let loopCount = 0;
  const MAX_LOOPS = 500;

  while (remainingMinutes > 0 && loopCount < MAX_LOOPS) {
    loopCount++;
    const zoned = getZonedTimeComponents(cursor, timezone);
    const dayOfWeek = zoned.dayOfWeek.toLowerCase();
    const [curH, curM] = zoned.timeString.split(':').map(Number);
    const curMins = curH * 60 + curM;

    if (!isOvernight) {
      // Normal daytime shift (e.g., 09:00 - 18:00)
      const isWorkingDay = workingDays.includes(dayOfWeek);

      if (!isWorkingDay) {
        cursor = advanceToNextCalendarDayStart(cursor, timezone, startMins);
        continue;
      }

      if (curMins < startMins) {
        // Working day, but before shift starts -> advance to start of shift
        const diffMins = startMins - curMins;
        cursor = new Date(cursor.getTime() + diffMins * 60 * 1000);
        continue;
      }

      if (curMins >= endMins) {
        // Shift ended for today -> advance to start of next calendar day's shift
        cursor = advanceToNextCalendarDayStart(cursor, timezone, startMins);
        continue;
      }

      // Cursor is currently inside the active shift window
      const availableToday = endMins - curMins;
      if (remainingMinutes <= availableToday) {
        cursor = new Date(cursor.getTime() + remainingMinutes * 60 * 1000);
        remainingMinutes = 0;
        break;
      } else {
        cursor = new Date(cursor.getTime() + availableToday * 60 * 1000);
        remainingMinutes -= availableToday;
        cursor = advanceToNextCalendarDayStart(cursor, timezone, startMins);
      }
    } else {
      // Overnight shift (e.g., 22:00 - 06:00)
      const yesterdayDay = zoned.yesterdayDayOfWeek.toLowerCase();
      const inEvening = workingDays.includes(dayOfWeek) && curMins >= startMins;
      const inMorning = workingDays.includes(yesterdayDay) && curMins < endMins;

      if (inEvening) {
        const availableTillMidnight = 1440 - curMins;
        const availableInShift = availableTillMidnight + endMins;
        if (remainingMinutes <= availableInShift) {
          cursor = new Date(cursor.getTime() + remainingMinutes * 60 * 1000);
          remainingMinutes = 0;
          break;
        } else {
          cursor = new Date(cursor.getTime() + availableInShift * 60 * 1000);
          remainingMinutes -= availableInShift;
          cursor = advanceToTimeToday(cursor, timezone, startMins);
        }
      } else if (inMorning) {
        const availableInMorning = endMins - curMins;
        if (remainingMinutes <= availableInMorning) {
          cursor = new Date(cursor.getTime() + remainingMinutes * 60 * 1000);
          remainingMinutes = 0;
          break;
        } else {
          cursor = new Date(cursor.getTime() + availableInMorning * 60 * 1000);
          remainingMinutes -= availableInMorning;
          cursor = advanceToTimeToday(cursor, timezone, startMins);
        }
      } else {
        // Daytime off-duty period between shifts
        cursor = advanceToTimeToday(cursor, timezone, startMins);
      }
    }
  }

  return cursor;
}


module.exports = { legacyAddBusinessMinutes: addBusinessMinutes };
