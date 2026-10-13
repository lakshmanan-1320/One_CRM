/**
 * backend/src/modules/platform/sla/sla.validation.js
 *
 * Zod validation schemas for dynamic SLA policies.
 */

const { z } = require('zod');

const priorityParamSchema = z.object({
  priority: z.enum(['urgent', 'high', 'medium', 'low'], {
    errorMap: () => ({ message: "Priority must be one of 'urgent', 'high', 'medium', or 'low'" }),
  }),
});

const updateSlaPolicySchema = z
  .object({
    first_response_time_minutes: z.coerce
      .number({ invalid_type_error: 'First response time must be a number' })
      .int('First response time must be an integer')
      .min(1, 'First response target must be at least 1 minute')
      .max(10080, 'First response target cannot exceed 7 days (10,080 minutes)')
      .optional(),

    resolution_time_minutes: z.coerce
      .number({ invalid_type_error: 'Resolution time must be a number' })
      .int('Resolution time must be an integer')
      .min(1, 'Resolution target must be at least 1 minute')
      .max(43200, 'Resolution target cannot exceed 30 days (43,200 minutes)')
      .optional(),

    manager_grace_time_minutes: z.coerce
      .number({ invalid_type_error: 'Manager grace time must be a number' })
      .int('Manager grace time must be an integer')
      .min(1, 'Manager grace target must be at least 1 minute')
      .max(10080, 'Manager grace target cannot exceed 7 days (10,080 minutes)')
      .optional(),

    use_business_hours: z.coerce.boolean().optional(),
    is_active: z.coerce.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.first_response_time_minutes && data.resolution_time_minutes) {
        return data.resolution_time_minutes >= data.first_response_time_minutes;
      }
      return true;
    },
    {
      message: 'Resolution time cannot be less than First Response time',
      path: ['resolution_time_minutes'],
    }
  );

module.exports = {
  priorityParamSchema,
  updateSlaPolicySchema,
};
