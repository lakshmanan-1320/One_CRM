const { z } = require('zod');
const { DAYS, isValidTimeZone } = require('../sla/slaCalendar');

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const range = z
  .object({
    day: z.enum(DAYS),
    start: z.string().regex(HHMM, 'Use HH:MM (24h)'),
    end: z.string().regex(HHMM, 'Use HH:MM (24h)'),
  })
  .strict()
  .refine((r) => r.start !== r.end, 'Start and end time must differ');

const fields = {
  name: z.string().trim().min(2).max(120),
  timezone: z.string().trim().refine(isValidTimeZone, 'Unknown timezone (use an IANA name such as Asia/Kolkata)'),
  is_24x7: z.boolean(),
  schedule: z.array(range).max(50).default([]),
  holidays: z
    .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'))
    .max(366)
    .default([]),
  is_active: z.boolean().optional(),
};

const withScheduleRule = (schema) =>
  schema.refine((v) => v.is_24x7 || (v.schedule && v.schedule.length > 0), {
    message: 'Add at least one working time range, or mark the calendar as 24×7',
    path: ['schedule'],
  });

const businessHoursSchema = withScheduleRule(z.object(fields).strict());

module.exports = { businessHoursSchema };
