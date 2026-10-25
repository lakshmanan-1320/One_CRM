const { z } = require('zod');

const level = z.coerce.number().int().min(0).max(99);

const createRoleSchema = z.object({
  role_name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().nullable(),
  hierarchy_level: level.optional().default(0),
  is_supervisory: z.boolean().optional().default(false),
}).strict();

const updateRoleSchema = z.object({
  role_name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  is_supervisory: z.boolean().optional(),
  is_active: z.boolean().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, { message: 'No changes supplied' });

const roleLevelSchema = z.object({
  hierarchy_level: level,
}).strict();

module.exports = { createRoleSchema, updateRoleSchema, roleLevelSchema };
