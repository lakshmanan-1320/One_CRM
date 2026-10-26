/**
 * src/modules/platform/shifts/shifts.validation.js
 *
 * Validation schemas for dynamic shift master and employee shift assignments.
 */

const { z } = require('zod');

const shiftCodeRegex = /^[a-z0-9_-]+$/;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const VALID_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

// Helper to normalize "HH:mm" -> "HH:mm:00"
function normalizeTime(val) {
  if (!val) return val;
  const parts = val.split(':');
  if (parts.length === 2) {
    return `${parts[0]}:${parts[1]}:00`;
  }
  return val;
}

const createShiftSchema = z
  .object({
    shift_name: z
      .string({ required_error: 'shift_name is required' })
      .trim()
      .min(2, 'shift_name must be at least 2 characters')
      .max(120, 'shift_name must be at most 120 characters'),

    shift_code: z
      .string({ required_error: 'shift_code is required' })
      .trim()
      .min(2, 'shift_code must be at least 2 characters')
      .max(60, 'shift_code must be at most 60 characters')
      .regex(
        shiftCodeRegex,
        'shift_code must contain only lowercase letters, numbers, dashes, and underscores'
      ),

    start_time: z
      .string({ required_error: 'start_time is required' })
      .regex(timeRegex, 'start_time must be in HH:mm or HH:mm:ss format')
      .transform(normalizeTime),

    end_time: z
      .string({ required_error: 'end_time is required' })
      .regex(timeRegex, 'end_time must be in HH:mm or HH:mm:ss format')
      .transform(normalizeTime),

    timezone: z
      .string()
      .trim()
      .max(64)
      .optional()
      .default('Asia/Kolkata'),

    working_days: z
      .array(z.enum(VALID_DAYS, { errorMap: () => ({ message: 'Invalid day of week' }) }))
      .min(1, 'working_days must contain at least 1 day')
      .default(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']),

    is_active: z.boolean().optional().default(true),
  })
  .refine((data) => data.start_time !== data.end_time, {
    message: 'Start time and end time cannot be identical. Zero-duration shifts are not allowed.',
    path: ['end_time'],
  });

const updateShiftSchema = z
  .object({
    shift_name: z
      .string()
      .trim()
      .min(2, 'shift_name must be at least 2 characters')
      .max(120, 'shift_name must be at most 120 characters')
      .optional(),

    shift_code: z
      .string()
      .trim()
      .min(2, 'shift_code must be at least 2 characters')
      .max(60, 'shift_code must be at most 60 characters')
      .regex(
        shiftCodeRegex,
        'shift_code must contain only lowercase letters, numbers, dashes, and underscores'
      )
      .optional(),

    start_time: z
      .string()
      .regex(timeRegex, 'start_time must be in HH:mm or HH:mm:ss format')
      .transform(normalizeTime)
      .optional(),

    end_time: z
      .string()
      .regex(timeRegex, 'end_time must be in HH:mm or HH:mm:ss format')
      .transform(normalizeTime)
      .optional(),

    timezone: z
      .string()
      .trim()
      .max(64)
      .optional(),

    working_days: z
      .array(z.enum(VALID_DAYS, { errorMap: () => ({ message: 'Invalid day of week' }) }))
      .min(1, 'working_days must contain at least 1 day')
      .optional(),

    is_active: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.start_time && data.end_time) {
        return data.start_time !== data.end_time;
      }
      return true;
    },
    {
      message: 'Start time and end time cannot be identical. Zero-duration shifts are not allowed.',
      path: ['end_time'],
    }
  );

const updateShiftStatusSchema = z.object({
  is_active: z.boolean({ required_error: 'is_active is required' }),
});

const assignShiftMemberSchema = z
  .object({
    platform_user_id: z
      .string({ required_error: 'platform_user_id is required' })
      .uuid('Invalid platform_user_id UUID'),

    effective_from: z
      .string({ required_error: 'effective_from is required' })
      .regex(dateRegex, 'effective_from must be in YYYY-MM-DD format'),

    effective_to: z
      .string()
      .regex(dateRegex, 'effective_to must be in YYYY-MM-DD format')
      .optional()
      .nullable(),

    is_active: z.boolean().optional().default(true),
  })
  .refine(
    (data) => {
      if (data.effective_to && data.effective_from) {
        return data.effective_to >= data.effective_from;
      }
      return true;
    },
    {
      message: 'effective_to must be on or after effective_from',
      path: ['effective_to'],
    }
  );

const updateShiftMemberSchema = z
  .object({
    effective_from: z
      .string()
      .regex(dateRegex, 'effective_from must be in YYYY-MM-DD format')
      .optional(),

    effective_to: z
      .string()
      .regex(dateRegex, 'effective_to must be in YYYY-MM-DD format')
      .optional()
      .nullable(),

    is_active: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.effective_to && data.effective_from) {
        return data.effective_to >= data.effective_from;
      }
      return true;
    },
    {
      message: 'effective_to must be on or after effective_from',
      path: ['effective_to'],
    }
  );

const assignDepartmentToShiftSchema = z
  .object({
    department_id: z
      .string({ required_error: 'department_id is required' })
      .uuid('Invalid department_id UUID'),

    user_ids: z
      .array(z.string().uuid('Invalid user UUID'))
      .optional(),

    effective_from: z
      .string({ required_error: 'effective_from is required' })
      .regex(dateRegex, 'effective_from must be in YYYY-MM-DD format'),

    effective_to: z
      .string()
      .regex(dateRegex, 'effective_to must be in YYYY-MM-DD format')
      .optional()
      .nullable(),

    is_active: z.boolean().optional().default(true),
  })
  .refine(
    (data) => {
      if (data.effective_to && data.effective_from) {
        return data.effective_to >= data.effective_from;
      }
      return true;
    },
    {
      message: 'effective_to must be on or after effective_from',
      path: ['effective_to'],
    }
  );

const distributeShiftsSchema = z.object({
  department_id: z.string({ required_error: 'department_id is required' }).uuid('Invalid department_id UUID'),
  shift_cycle: z.array(z.string().uuid('Invalid shift UUID')).min(1, 'Choose at least one shift'),
  manager_shift_id: z.string().uuid('Invalid shift UUID').optional().nullable(),
  start_date: z.string({ required_error: 'start_date is required' }).regex(dateRegex, 'start_date must be in YYYY-MM-DD format'),
  replace: z.boolean().optional().default(true),
  rotate: z.boolean().optional().default(false),
  overrides: z
    .array(z.object({
      platform_user_id: z.string().uuid('Invalid user UUID'),
      shift_id: z.string().uuid('Invalid shift UUID').nullable(),
    }))
    .optional()
    .default([]),
});

const bulkAssignShiftSchema = z
  .object({
    user_ids: z.array(z.string().uuid('Invalid user UUID')).min(1, 'Select at least one person'),
    effective_from: z.string({ required_error: 'effective_from is required' }).regex(dateRegex, 'effective_from must be in YYYY-MM-DD format'),
    effective_to: z.string().regex(dateRegex, 'effective_to must be in YYYY-MM-DD format').optional().nullable(),
    replace: z.boolean().optional().default(true),
  })
  .refine((d) => !d.effective_to || d.effective_to >= d.effective_from, {
    message: 'effective_to must be on or after effective_from',
    path: ['effective_to'],
  });

function validate(schema) {
  return (req, res, next) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  createShiftSchema,
  updateShiftSchema,
  updateShiftStatusSchema,
  assignShiftMemberSchema,
  updateShiftMemberSchema,
  assignDepartmentToShiftSchema,
  distributeShiftsSchema,
  bulkAssignShiftSchema,
  validate,
  normalizeTime,
};
