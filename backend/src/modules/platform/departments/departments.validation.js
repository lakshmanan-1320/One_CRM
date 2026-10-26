/**
 * src/modules/platform/departments/departments.validation.js
 *
 * Validation schemas for platform department management.
 */

const { z } = require('zod');

const departmentCodeRegex = /^[a-z0-9_-]+$/;

const createDepartmentSchema = z.object({
  department_name: z
    .string({ required_error: 'department_name is required' })
    .trim()
    .min(2, 'department_name must be at least 2 characters')
    .max(100, 'department_name must be at most 100 characters'),

  department_code: z
    .string({ required_error: 'department_code is required' })
    .trim()
    .min(2, 'department_code must be at least 2 characters')
    .max(60, 'department_code must be at most 60 characters')
    .regex(
      departmentCodeRegex,
      'department_code must only contain lowercase alphanumeric characters, dashes, and underscores'
    ),

  description: z
    .string()
    .trim()
    .max(500, 'description must be at most 500 characters')
    .optional()
    .nullable(),

  is_active: z.boolean().optional().default(true),

  // Support hours: SLA calendar for this department's tickets (null = default).
  business_hours_id: z.string().uuid('Invalid business_hours_id').nullable().optional(),
  // Reassign open tickets when their assignee goes off shift.
  handover_policy: z.enum(['NONE', 'URGENT_HIGH', 'ALL_OPEN']).optional(),
  handover_grace_minutes: z.coerce.number().int().min(0).max(240).optional(),
});

const updateDepartmentSchema = z.object({
  department_name: z
    .string()
    .trim()
    .min(2, 'department_name must be at least 2 characters')
    .max(100, 'department_name must be at most 100 characters')
    .optional(),

  department_code: z
    .string()
    .trim()
    .min(2, 'department_code must be at least 2 characters')
    .max(60, 'department_code must be at most 60 characters')
    .regex(
      departmentCodeRegex,
      'department_code must only contain lowercase alphanumeric characters, dashes, and underscores'
    )
    .optional(),

  description: z
    .string()
    .trim()
    .max(500, 'description must be at most 500 characters')
    .optional()
    .nullable(),

  is_active: z.boolean().optional(),

  // Support hours: SLA calendar for this department's tickets (null = default).
  business_hours_id: z.string().uuid('Invalid business_hours_id').nullable().optional(),
  // Reassign open tickets when their assignee goes off shift.
  handover_policy: z.enum(['NONE', 'URGENT_HIGH', 'ALL_OPEN']).optional(),
  handover_grace_minutes: z.coerce.number().int().min(0).max(240).optional(),
});

const updateDepartmentStatusSchema = z.object({
  is_active: z.boolean({ required_error: 'is_active is required' }),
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
  createDepartmentSchema,
  updateDepartmentSchema,
  updateDepartmentStatusSchema,
  validate,
};
