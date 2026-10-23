/**
 * src/modules/platform/department-members/departmentMembers.validation.js
 *
 * Validation schemas for platform department members management.
 */

const { z } = require('zod');

const addDepartmentMemberSchema = z.object({
  platform_user_id: z
    .string({ required_error: 'platform_user_id is required' })
    .uuid('Invalid platform_user_id UUID'),
  is_eligible_for_assignment: z.boolean().optional().default(true),
  max_workload: z
    .number()
    .int()
    .min(1, 'max_workload must be at least 1')
    .max(100, 'max_workload cannot exceed 100')
    .optional()
    .default(5),
  is_active: z.boolean().optional().default(true),
});

const updateDepartmentMemberSchema = z.object({
  is_eligible_for_assignment: z.boolean().optional(),
  // Email unassigned client replies in this department to this member.
  receives_unassigned_alerts: z.boolean().optional(),
  max_workload: z
    .number()
    .int()
    .min(1, 'max_workload must be at least 1')
    .max(100, 'max_workload cannot exceed 100')
    .optional(),
  is_active: z.boolean().optional(),
});

const updateDepartmentMemberStatusSchema = z.object({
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
  addDepartmentMemberSchema,
  updateDepartmentMemberSchema,
  updateDepartmentMemberStatusSchema,
  validate,
};
