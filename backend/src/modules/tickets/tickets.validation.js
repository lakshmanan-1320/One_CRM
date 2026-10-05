/**
 * backend/src/modules/tickets/tickets.validation.js
 *
 * Zod validation schemas for Ticket operations.
 */

const { z } = require('zod');
const ApiError = require('../../common/errors/ApiError');

const createTicketSchema = z
  .object({
    subject: z
      .string({ required_error: 'Subject is required.' })
      .trim()
      .min(5, 'Subject must be at least 5 characters.')
      .max(255, 'Subject cannot exceed 255 characters.'),

    category_id: z
      .string()
      .uuid('Valid category ID is required.')
      .optional()
      .nullable(),

    sub_category_id: z
      .string()
      .uuid('Valid sub-category ID is required.')
      .optional()
      .nullable(),

    is_other: z.boolean().optional().default(false),

    description: z
      .string({ required_error: 'Description is required.' })
      .trim()
      .min(10, 'Description must be at least 10 characters.')
      .max(5000, 'Description cannot exceed 5000 characters.'),

    attachments: z
      .array(
        z.object({
          file_name: z.string().min(1).max(255),
          file_size: z.number().int().positive().max(5 * 1024 * 1024, 'File size cannot exceed 5MB.'),
          file_type: z.string().min(1).max(100),
          file_content_base64: z.string().min(1, 'File content is required.'),
        })
      )
      .max(3, 'A maximum of 3 attachments are allowed per ticket.')
      .optional()
      .default([]),
  })
  .refine(
    (data) => data.is_other === true || (Boolean(data.category_id) && data.category_id.trim() !== ''),
    {
      message: 'Category is required unless "Other / Not Listed" is selected.',
      path: ['category_id'],
    }
  );

const classifyTicketSchema = z.object({
  category_id: z
    .string({ required_error: 'Category is required for classification.' })
    .uuid('Valid category ID is required.'),

  sub_category_id: z
    .string()
    .uuid('Valid sub-category ID is required.')
    .optional()
    .nullable(),
});

/**
 * Express middleware to validate request body against a Zod schema.
 */
function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      return next(
        ApiError.badRequest('Ticket validation failed.', 'VALIDATION_ERROR', details)
      );
    }
    req.body = result.data;
    next();
  };
}

module.exports = {
  createTicketSchema,
  classifyTicketSchema,
  validate,
};
