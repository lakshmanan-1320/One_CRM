/**
 * src/modules/platform/ticket-categories/ticketCategories.validation.js
 *
 * Zod validation schemas for platform ticket categories and sub-categories.
 */

const { z } = require('zod');

const categoryCodeRegex = /^[a-z0-9_-]+$/;
const priorityEnum = z.enum(['low', 'medium', 'high', 'urgent'], {
  errorMap: () => ({ message: 'default_priority must be one of: low, medium, high, urgent' }),
});

const createCategorySchema = z.object({
  department_id: z
    .string({ required_error: 'department_id is required' })
    .uuid('department_id must be a valid UUID'),

  parent_category_id: z
    .string()
    .uuid('parent_category_id must be a valid UUID')
    .optional()
    .nullable(),

  category_name: z
    .string({ required_error: 'category_name is required' })
    .trim()
    .min(2, 'category_name must be at least 2 characters')
    .max(100, 'category_name must be at most 100 characters'),

  category_code: z
    .string({ required_error: 'category_code is required' })
    .trim()
    .min(2, 'category_code must be at least 2 characters')
    .max(60, 'category_code must be at most 60 characters')
    .regex(
      categoryCodeRegex,
      'category_code must only contain lowercase alphanumeric characters, dashes, and underscores'
    ),

  description: z
    .string()
    .trim()
    .max(500, 'description must be at most 500 characters')
    .optional()
    .nullable(),

  default_priority: priorityEnum.optional().default('medium'),

  is_active: z.boolean().optional().default(true),

  sort_order: z
    .number({ invalid_type_error: 'sort_order must be an integer' })
    .int('sort_order must be an integer')
    .min(0, 'sort_order must be greater than or equal to 0')
    .max(9999, 'sort_order cannot exceed 9999')
    .optional()
    .default(0),
});

const updateCategorySchema = z.object({
  department_id: z
    .string()
    .uuid('department_id must be a valid UUID')
    .optional(),

  parent_category_id: z
    .string()
    .uuid('parent_category_id must be a valid UUID')
    .optional()
    .nullable(),

  category_name: z
    .string()
    .trim()
    .min(2, 'category_name must be at least 2 characters')
    .max(100, 'category_name must be at most 100 characters')
    .optional(),

  category_code: z
    .string()
    .trim()
    .min(2, 'category_code must be at least 2 characters')
    .max(60, 'category_code must be at most 60 characters')
    .regex(
      categoryCodeRegex,
      'category_code must only contain lowercase alphanumeric characters, dashes, and underscores'
    )
    .optional(),

  description: z
    .string()
    .trim()
    .max(500, 'description must be at most 500 characters')
    .optional()
    .nullable(),

  default_priority: priorityEnum.optional(),

  is_active: z.boolean().optional(),

  sort_order: z
    .number({ invalid_type_error: 'sort_order must be an integer' })
    .int('sort_order must be an integer')
    .min(0, 'sort_order must be greater than or equal to 0')
    .max(9999, 'sort_order cannot exceed 9999')
    .optional(),
});

const updateCategoryStatusSchema = z.object({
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
  createCategorySchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
  validate,
};
