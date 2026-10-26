/**
 * backend/src/modules/platform/sla/slaCalendar.js
 *
 * Pure calendar maths for SLA clocks (no DB access).
 *
 * A calendar is:
 *   { is_24x7, timezone, schedule: [{ day, start, end }], holidays: ['YYYY-MM-DD'] }
 * - 24×7: every minute counts (holidays ignored).
 * - schedule ranges are local times in `timezone`; end <= start means the range
 *   runs past midnight into the next day (e.g. 22:00–06:00).
 * - A holiday removes the ranges that START on that local date.
 */

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const SEARCH_LIMIT_DAYS = 400;

const TWENTY_FOUR_SEVEN = Object.freeze({
  business_hours_id: null,
  name: '24×7',
  is_24x7: true,
  timezone: 'Asia/Kolkata',
  schedule: [],
  holidays: [],
});

const formatterCache = new Map();
function partsFormatter(timeZone) {
  if (!formatterCache.has(timeZone)) {
    formatterCache.set(
      timeZone,
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        weekday: 'long',
      })
    );
  }
  return formatterCache.get(timeZone);
}

/** Local wall-clock parts of an instant in a timezone. */
function localParts(instantMs, timeZone) {
  const parts = Object.fromEntries(partsFormatter(timeZone).formatToParts(new Date(instantMs)).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: parts.weekday.toLowerCase(),
  };
}

/** Offset (ms) of `timeZone` from UTC at an instant. */
function offsetAt(instantMs, timeZone) {
  const p = localParts(instantMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - (instantMs - (instantMs % 1000));
}

/** Instant for a local date + "HH:MM" in a timezone (DST-safe). */
function localToInstant(year, month, day, hhmm, timeZone) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const guess = Date.UTC(year, month - 1, day, h || 0, m || 0);
  let instant = guess - offsetAt(guess, timeZone);
  const corrected = guess - offsetAt(instant, timeZone);
  if (corrected !== instant) instant = corrected;
  return instant;
}

function isValidTimeZone(timeZone) {
  try {
    partsFormatter(timeZone);
    return true;
  } catch (_) {
    return false;
  }
}

const pad = (n) => String(n).padStart(2, '0');
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Working intervals [startMs, endMs) for ranges that start on one local date. */
function intervalsForLocalDate(calendar, year, month, day) {
  const dateKey = `${year}-${pad(month)}-${pad(day)}`;
  if ((calendar.holidays || []).includes(dateKey)) return [];
  const weekday = DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const out = [];
  for (const range of calendar.schedule || []) {
    if (String(range.day).toLowerCase() !== weekday) continue;
    const startMs = localToInstant(year, month, day, range.start, calendar.timezone);
    let endMs;
    if (toMinutes(range.end) <= toMinutes(range.start)) {
      const next = new Date(Date.UTC(year, month - 1, day) + DAY);
      endMs = localToInstant(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), range.end, calendar.timezone);
    } else {
      endMs = localToInstant(year, month, day, range.end, calendar.timezone);
    }
    if (endMs > startMs) out.push([startMs, endMs]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Yields working intervals in chronological order, starting the day before `fromMs`. */
function* workingIntervals(calendar, fromMs) {
  const p = localParts(fromMs, calendar.timezone);
  let cursorDay = Date.UTC(p.year, p.month - 1, p.day) - DAY; // include yesterday's overnight ranges
  for (let i = 0; i < SEARCH_LIMIT_DAYS; i += 1, cursorDay += DAY) {
    const d = new Date(cursorDay);
    for (const interval of intervalsForLocalDate(calendar, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())) {
      yield interval;
    }
  }
}

function hasWorkingTime(calendar) {
  return Boolean(calendar?.is_24x7) || (Array.isArray(calendar?.schedule) && calendar.schedule.length > 0);
}

const toMs = (value) => (value instanceof Date ? value.getTime() : new Date(value).getTime());

/**
 * Adds working minutes to a start time. Outside working time the clock is
 * paused. Returns a Date. A calendar without any working time falls back to
 * wall-clock minutes (never returns a garbage date).
 */
function addWorkingMinutes(start, minutes, calendar) {
  const startMs = toMs(start);
  let remaining = Math.max(0, Number(minutes) || 0) * MINUTE;
  if (!remaining) return new Date(startMs);
  if (!calendar || calendar.is_24x7 || !hasWorkingTime(calendar)) return new Date(startMs + remaining);

  let cursor = startMs;
  for (const [s, e] of workingIntervals(calendar, startMs)) {
    if (e <= cursor) continue;
    const from = Math.max(s, cursor);
    const available = e - from;
    if (available >= remaining) return new Date(from + remaining);
    remaining -= available;
    cursor = e;
  }
  return new Date(cursor + remaining);
}

/** Working minutes between two instants (0 when `to` <= `from`). */
function workingMinutesBetween(from, to, calendar) {
  const fromMs = toMs(from);
  const toMsValue = toMs(to);
  if (!(toMsValue > fromMs)) return 0;
  if (!calendar || calendar.is_24x7 || !hasWorkingTime(calendar)) return (toMsValue - fromMs) / MINUTE;

  let total = 0;
  let cursor = fromMs;
  for (const [s, e] of workingIntervals(calendar, fromMs)) {
    if (s >= toMsValue) break;
    if (e <= cursor) continue;
    const a = Math.max(s, cursor);
    const b = Math.min(e, toMsValue);
    if (b > a) total += b - a;
    cursor = Math.max(cursor, e);
  }
  return total / MINUTE;
}

/** Whether an instant falls inside working time. */
function isWorkingTime(at, calendar) {
  if (!calendar || calendar.is_24x7) return true;
  const atMs = toMs(at);
  for (const [s, e] of workingIntervals(calendar, atMs)) {
    if (s > atMs) return false;
    if (atMs >= s && atMs < e) return true;
  }
  return false;
}

/** Calendar snapshot stored on tickets (only fields the maths needs + label). */
function snapshotOf(row) {
  if (!row) return { ...TWENTY_FOUR_SEVEN };
  return {
    business_hours_id: row.business_hours_id || null,
    name: row.name || (row.is_24x7 ? '24×7' : 'Business hours'),
    is_24x7: Boolean(row.is_24x7),
    timezone: row.timezone || 'Asia/Kolkata',
    schedule: row.is_24x7 ? [] : (row.schedule || []).map((r) => ({ day: String(r.day).toLowerCase(), start: r.start, end: r.end })),
    holidays: row.is_24x7 ? [] : [...(row.holidays || [])],
  };
}

/** Legacy shift object ({ start_time, end_time, working_days, timezone }) -> calendar. */
function calendarFromShift(shift) {
  const start = String(shift?.start_time || '09:00').slice(0, 5);
  const end = String(shift?.end_time || '18:00').slice(0, 5);
  const days = Array.isArray(shift?.working_days) ? shift.working_days : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  return {
    business_hours_id: null,
    name: shift?.shift_name || 'Business hours',
    is_24x7: false,
    timezone: shift?.timezone || 'Asia/Kolkata',
    schedule: days.map((day) => ({ day: String(day).toLowerCase(), start, end })),
    holidays: [],
  };
}

/** Short human label, e.g. "24×7" or "Mon–Fri 09:00–18:00 (Asia/Kolkata)". */
function describeCalendar(calendar) {
  if (!calendar || calendar.is_24x7) return '24×7';
  const byRange = new Map();
  for (const r of calendar.schedule || []) {
    const key = `${r.start}–${r.end}`;
    if (!byRange.has(key)) byRange.set(key, []);
    byRange.get(key).push(DAYS.indexOf(String(r.day).toLowerCase()));
  }
  const short = (i) => DAYS[i].slice(0, 3).replace(/^./, (c) => c.toUpperCase());
  const parts = [...byRange.entries()].map(([range, idx]) => {
    const sorted = [...new Set(idx)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const contiguous = sorted.every((v, i) => i === 0 || (sorted[i - 1] + 1) % 7 === v);
    const days = sorted.length > 2 && contiguous ? `${short(sorted[0])}–${short(sorted[sorted.length - 1])}` : sorted.map(short).join(', ');
    return `${days} ${range}`;
  });
  return `${parts.join('; ')} (${calendar.timezone})`;
}

module.exports = {
  DAYS,
  TWENTY_FOUR_SEVEN,
  addWorkingMinutes,
  workingMinutesBetween,
  isWorkingTime,
  snapshotOf,
  calendarFromShift,
  describeCalendar,
  isValidTimeZone,
  localParts,
  localToInstant,
};
